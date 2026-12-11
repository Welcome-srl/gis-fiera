package it.welcome.gisfiera

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import android.webkit.GeolocationPermissions
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.core.content.FileProvider
import androidx.webkit.WebViewAssetLoader
import java.io.File

/**
 * Guscio Android della mappa: mostra l'app web contenuta nell'APK (cartella assets/www).
 * App e dati sono dentro il pacchetto, quindi funzionano senza rete dal primo avvio;
 * la mappa di base (tasselli) e l'ortofoto arrivano da internet quando c'e'.
 */
class MainActivity : Activity() {

    private lateinit var web: WebView
    private var geoOrigine: String? = null
    private var geoRisposta: GeolocationPermissions.Callback? = null
    private var sceltaFile: ValueCallback<Array<Uri>>? = null

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val assets = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        web = WebView(this)
        setContentView(web)

        val versione = try {
            packageManager.getPackageInfo(packageName, 0).versionName ?: ""
        } catch (e: Exception) { "" }

        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            setGeolocationEnabled(true)
            allowFileAccess = false
            allowContentAccess = false
            // I server dei tasselli chiedono che l'app si identifichi.
            userAgentString = "$userAgentString GISFieraWelcome/$versione"
        }

        web.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                assets.shouldInterceptRequest(request.url)

            // I collegamenti esterni (es. le pagine delle licenze) si aprono nel browser.
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                if (request.url.host == HOST) return false
                try { startActivity(Intent(Intent.ACTION_VIEW, request.url)) } catch (e: Exception) { /* nessun browser */ }
                return true
            }
        }

        // Ponte verso Android per cio' che la pagina non puo' fare da sola:
        // aprire WhatsApp/browser e consegnare un file all'app scelta per l'invio.
        web.addJavascriptInterface(Ponte(), "AndroidGis")

        web.webChromeClient = object : WebChromeClient() {
            // Scelta del file CSV degli operatori
            override fun onShowFileChooser(
                webView: WebView, filePathCallback: ValueCallback<Array<Uri>>, fileChooserParams: FileChooserParams
            ): Boolean {
                sceltaFile?.onReceiveValue(null)
                sceltaFile = filePathCallback
                val scegli = Intent(Intent.ACTION_GET_CONTENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "*/*"
                }
                return try {
                    startActivityForResult(Intent.createChooser(scegli, "Scegli il file"), RICHIESTA_FILE)
                    true
                } catch (e: Exception) {
                    sceltaFile = null
                    false
                }
            }

            override fun onGeolocationPermissionsShowPrompt(origin: String, callback: GeolocationPermissions.Callback) {
                if (posizioneConcessa()) {
                    callback.invoke(origin, true, false)
                } else {
                    geoOrigine = origin
                    geoRisposta = callback
                    requestPermissions(
                        arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION),
                        RICHIESTA_POSIZIONE
                    )
                }
            }
        }

        if (savedInstanceState == null) web.loadUrl("https://$HOST/assets/www/index.html")
        else web.restoreState(savedInstanceState)
    }

    private fun posizioneConcessa(): Boolean =
        checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED ||
            checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode != RICHIESTA_POSIZIONE) return
        geoRisposta?.invoke(geoOrigine, posizioneConcessa(), false)
        geoRisposta = null
        geoOrigine = null
    }

    @Deprecated("Usato per la scelta del file")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode != RICHIESTA_FILE) return
        sceltaFile?.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode, data))
        sceltaFile = null
    }

    inner class Ponte {
        @JavascriptInterface
        fun apri(url: String) {
            val u = Uri.parse(url)
            if (u.scheme != "https") return
            runOnUiThread {
                try { startActivity(Intent(Intent.ACTION_VIEW, u)) } catch (e: Exception) { /* nessuna app adatta */ }
            }
        }

        @JavascriptInterface
        fun condividiFile(nome: String, testo: String) {
            val sicuro = nome.replace(Regex("[^A-Za-z0-9._-]"), "_").take(80).ifEmpty { "registro.csv" }
            try {
                val cartella = File(cacheDir, "esporta").apply { mkdirs() }
                cartella.listFiles()?.forEach { it.delete() }
                val file = File(cartella, sicuro)
                file.writeText(testo, Charsets.UTF_8)
                val uri = FileProvider.getUriForFile(this@MainActivity, "$packageName.fileprovider", file)
                val invia = Intent(Intent.ACTION_SEND).apply {
                    type = "text/csv"
                    putExtra(Intent.EXTRA_STREAM, uri)
                    putExtra(Intent.EXTRA_SUBJECT, sicuro)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }
                runOnUiThread {
                    try { startActivity(Intent.createChooser(invia, "Invia il registro")) } catch (e: Exception) { /* nessuna app adatta */ }
                }
            } catch (e: Exception) { /* file non scritto */ }
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }

    override fun onDestroy() {
        web.destroy()
        super.onDestroy()
    }

    private companion object {
        const val HOST = "appassets.androidplatform.net"
        const val RICHIESTA_POSIZIONE = 1
        const val RICHIESTA_FILE = 2
    }
}
