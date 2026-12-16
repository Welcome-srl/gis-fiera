package it.welcome.gisfiera

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.util.Base64
import android.webkit.GeolocationPermissions
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.core.content.FileProvider
import androidx.core.content.IntentCompat
import androidx.webkit.WebViewAssetLoader
import java.io.ByteArrayOutputStream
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
    private var fotoFile: File? = null
    private var fotoUri: Uri? = null
    @Volatile private var fileInArrivo: ByteArray? = null
    @Volatile private var nomeInArrivo: String = ""

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // foto e registri preparati per l'invio non restano sul telefono: a ogni avvio la memoria temporanea si svuota
        if (savedInstanceState == null) listOf("esporta", "foto").forEach { d -> try { File(cacheDir, d).listFiles()?.forEach { it.delete() } } catch (e: Exception) { /* cartella non presente */ } }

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
                fotoFile = null
                fotoUri = null
                val vuoleFoto = fileChooserParams.acceptTypes.any { it.startsWith("image/") }
                val scegli = Intent(Intent.ACTION_GET_CONTENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = if (vuoleFoto) "image/*" else "*/*"
                }
                // Segnalazioni: si apre la fotocamera; la foto finisce in un file dell'app (non in galleria).
                var fotocamera: Intent? = null
                if (vuoleFoto) {
                    try {
                        val cartella = File(cacheDir, "foto").apply { mkdirs() }
                        cartella.listFiles()?.forEach { it.delete() }
                        val f = File(cartella, "foto-${System.currentTimeMillis()}.jpg")
                        val uri = FileProvider.getUriForFile(this@MainActivity, "$packageName.fileprovider", f)
                        fotoFile = f
                        fotoUri = uri
                        fotocamera = Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply {
                            putExtra(MediaStore.EXTRA_OUTPUT, uri)
                            addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
                        }
                    } catch (e: Exception) {
                        fotocamera = null
                    }
                }
                return try {
                    if (fotocamera != null && fileChooserParams.isCaptureEnabled) {
                        try {
                            startActivityForResult(fotocamera, RICHIESTA_FILE)
                        } catch (e: Exception) {
                            // nessuna app fotocamera: si ripiega sulla scelta di un'immagine
                            startActivityForResult(Intent.createChooser(scegli, "Scegli la foto"), RICHIESTA_FILE)
                        }
                    } else {
                        val scelta = Intent.createChooser(scegli, "Scegli il file")
                        if (fotocamera != null) scelta.putExtra(Intent.EXTRA_INITIAL_INTENTS, arrayOf(fotocamera))
                        startActivityForResult(scelta, RICHIESTA_FILE)
                    }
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

        if (savedInstanceState == null) {
            leggiFileRicevuto(intent)
            web.loadUrl("https://$HOST/assets/www/index.html")
        }
        else web.restoreState(savedInstanceState)
    }

    private fun posizioneConcessa(): Boolean =
        checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED ||
            checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED

    override fun onNewIntent(intent: Intent?) {
        super.onNewIntent(intent)
        setIntent(intent)
        leggiFileRicevuto(intent)
    }

    /**
     * Un file Excel aperto o condiviso con l'app (da WhatsApp, dalla posta...): si legge in memoria
     * e si avvisa la pagina, che chiede conferma all'operatore prima di caricarlo come piano.
     */
    private fun leggiFileRicevuto(i: Intent?) {
        if (i == null) return
        val uri: Uri = when (i.action) {
            Intent.ACTION_VIEW -> i.data
            Intent.ACTION_SEND -> IntentCompat.getParcelableExtra(i, Intent.EXTRA_STREAM, Uri::class.java)
            else -> null
        } ?: return
        if (uri.scheme != "content") return
        try {
            val dati = ByteArrayOutputStream()
            contentResolver.openInputStream(uri)?.use { ingresso ->
                val pezzo = ByteArray(65536)
                var totale = 0
                while (true) {
                    val n = ingresso.read(pezzo)
                    if (n < 0) break
                    totale += n
                    if (totale > MAX_FILE) return          // oltre 25 MB non e' un piano
                    dati.write(pezzo, 0, n)
                }
            } ?: return
            var nome = "piano.xlsx"
            try {
                contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
                    if (c.moveToFirst() && !c.isNull(0)) nome = c.getString(0)
                }
            } catch (e: Exception) { /* nome non disponibile */ }
            nomeInArrivo = nome
            fileInArrivo = dati.toByteArray()
            web.post { web.evaluateJavascript("window.gisFileInArrivo && window.gisFileInArrivo()", null) }
        } catch (e: Exception) { /* file non leggibile */ }
    }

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
        var scelti = WebChromeClient.FileChooserParams.parseResult(resultCode, data)
        val f = fotoFile
        val u = fotoUri
        // la fotocamera non restituisce un indirizzo: la foto e' nel file preparato prima
        if ((scelti == null || scelti.isEmpty()) && resultCode == RESULT_OK && f != null && u != null && f.length() > 0) {
            scelti = arrayOf(u)
        }
        sceltaFile?.onReceiveValue(scelti)
        sceltaFile = null
    }

    inner class Ponte {
        @JavascriptInterface
        fun nomeFileInArrivo(): String = nomeInArrivo

        /** Consegna alla pagina il file ricevuto (in base64) una sola volta. */
        @JavascriptInterface
        fun prendiFileInArrivo(): String {
            val dati = fileInArrivo ?: return ""
            fileInArrivo = null
            return Base64.encodeToString(dati, Base64.NO_WRAP)
        }

        @JavascriptInterface
        fun apri(url: String) {
            val u = Uri.parse(url)
            if (u.scheme != "https") return
            runOnUiThread {
                try { startActivity(Intent(Intent.ACTION_VIEW, u)) } catch (e: Exception) { /* nessuna app adatta */ }
            }
        }

        @JavascriptInterface
        fun condividiFoto(nome: String, base64: String, testo: String) {
            if (base64.length > 12_000_000) return                 // circa 9 MB di immagine: oltre non e' una foto ridotta
            val sicuro = nome.replace(Regex("[^A-Za-z0-9._-]"), "_").take(80).ifEmpty { "segnalazione.jpg" }
            try {
                val byte = Base64.decode(base64, Base64.DEFAULT)
                // si accetta solo un JPEG vero (FF D8 all'inizio)
                if (byte.size < 4 || byte[0] != 0xFF.toByte() || byte[1] != 0xD8.toByte()) return
                val cartella = File(cacheDir, "esporta").apply { mkdirs() }
                cartella.listFiles()?.forEach { it.delete() }
                val file = File(cartella, if (sicuro.endsWith(".jpg")) sicuro else "$sicuro.jpg")
                file.writeBytes(byte)
                val uri = FileProvider.getUriForFile(this@MainActivity, "$packageName.fileprovider", file)
                runOnUiThread { inviaFoto(uri, testo.take(2000)) }
            } catch (e: Exception) { /* foto non scritta */ }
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

    /** Passa a WhatsApp (o all'app scelta) la foto della segnalazione con il suo testo. */
    private fun inviaFoto(uri: Uri, testo: String) {
        fun intento(pacchetto: String?) = Intent(Intent.ACTION_SEND).apply {
            type = "image/jpeg"
            putExtra(Intent.EXTRA_STREAM, uri)
            putExtra(Intent.EXTRA_TEXT, testo)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            if (pacchetto != null) setPackage(pacchetto)
        }
        for (p in listOf("com.whatsapp", "com.whatsapp.w4b")) {
            try { startActivity(intento(p)); return } catch (e: Exception) { /* non installato: si prova il successivo */ }
        }
        try { startActivity(Intent.createChooser(intento(null), "Invia la segnalazione")) } catch (e: Exception) { /* nessuna app adatta */ }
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
        const val MAX_FILE = 25 * 1024 * 1024
    }
}
