plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// Numero di versione: lo passa la compilazione automatica su GitHub.
val numeroVersione = (project.findProperty("versionCode") as String?)?.toInt() ?: 1

// L'app web (la stessa pubblicata su GitHub Pages) viene copiata dentro l'APK
// a ogni compilazione: una sola copia del codice, nella radice del repository.
val cartellaWeb = layout.buildDirectory.dir("generated/webassets")
val copiaWeb = tasks.register<Copy>("copiaWeb") {
    from(rootProject.file("..")) {
        include("index.html", "manifest.json", "css/**", "js/**", "vendor/**", "data/**", "icons/**", "fonts/**")
    }
    into(cartellaWeb.map { it.dir("www") })
}

android {
    namespace = "it.welcome.gisfiera"
    compileSdk = 34

    defaultConfig {
        applicationId = "it.welcome.gisfiera"
        minSdk = 26
        targetSdk = 34
        versionCode = numeroVersione
        versionName = (project.findProperty("nomeVersione") as String?) ?: "0.$numeroVersione"
    }

    sourceSets["main"].assets.srcDir(cartellaWeb)

    // Chiave di firma interna: resta sempre la stessa, cosi' ogni nuova versione
    // si installa sopra la precedente. NON sta nel repository: arriva dai "secrets"
    // di GitHub (FIRMA_KEYSTORE_BASE64, FIRMA_PASSWORD e, se serve, FIRMA_ALIAS).
    val fileFirma = rootProject.file("firma/firma.jks")
    val passwordFirma = System.getenv("FIRMA_PASSWORD") ?: ""
    val aliasFirma = System.getenv("FIRMA_ALIAS").let { if (it.isNullOrBlank()) "segnalazioni" else it }
    val firmaDisponibile = fileFirma.exists() && passwordFirma.isNotEmpty()
    // Mai un ripiego silenzioso: con un solo secret su due la compilazione si ferma.
    if (fileFirma.exists() != passwordFirma.isNotEmpty()) {
        throw GradleException("Firma incompleta: servono sia FIRMA_KEYSTORE_BASE64 sia FIRMA_PASSWORD.")
    }

    signingConfigs {
        if (firmaDisponibile) {
            create("interna") {
                storeFile = fileFirma
                storePassword = passwordFirma
                keyAlias = aliasFirma
                keyPassword = passwordFirma
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            // Senza chiave interna si usa la firma di prova (solo per test).
            signingConfig = signingConfigs.getByName(if (firmaDisponibile) "interna" else "debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

tasks.named("preBuild") { dependsOn(copiaWeb) }

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.webkit:webkit:1.11.0")
}
