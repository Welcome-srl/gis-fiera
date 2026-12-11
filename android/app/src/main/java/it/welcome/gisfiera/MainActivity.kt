package it.welcome.gisfiera

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import android.webkit.GeolocationPermissions
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.WebViewAssetLoader

/**
 * Guscio Android della mappa: mostra l'app web contenuta nell'APK (cartella assets/www).
 * App e dati sono dentro il pacchetto, quindi funzionano senza rete dal primo avvio;
 * la mappa di base (tasselli) e l'ortofoto arrivano da internet quando c'e'.
 */
class MainActivity : Activity() {

    private lateinit var web: WebView
    private var geoOrigine: String? = null
    private var geoRisposta: GeolocationPermissions.Callback? = null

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

        web.webChromeClient = object : WebChromeClient() {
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
    }
}
