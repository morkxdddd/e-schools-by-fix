import java.io.FileInputStream
import java.util.Properties

plugins {
    id("com.android.application")
}

// Release signing is configured locally. The keystore itself is not in the repo:
// see android-webview/README.md and keystore.properties.example.
val keystorePropsFile = rootProject.file("keystore.properties")
val keystoreProps = Properties().apply {
    if (keystorePropsFile.exists()) {
        FileInputStream(keystorePropsFile).use { load(it) }
    }
}

android {
    namespace = "by.eschools.plus.webview"
    compileSdk = 35

    defaultConfig {
        applicationId = "by.eschools.plus.webview"
        minSdk = 24
        targetSdk = 35
        versionCode = 11827
        versionName = "1.18.27"
    }

    signingConfigs {
        if (keystorePropsFile.exists()) {
            create("release") {
                storeFile = file(keystoreProps.getProperty("storeFile"))
                storePassword = keystoreProps.getProperty("storePassword")
                keyAlias = keystoreProps.getProperty("keyAlias")
                keyPassword = keystoreProps.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            if (keystorePropsFile.exists()) {
                signingConfig = signingConfigs.getByName("release")
            }
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

// Keep the Android prototype self-contained: copy the extension's content script
// into the APK assets at build time instead of maintaining a second copy in git.
val syncContentScript = tasks.register<Copy>("syncContentScript") {
    from(rootProject.file("../content.js"))
    from(rootProject.file("../login.js"))
    into(layout.buildDirectory.dir("generated/esplus/assets"))
}

android.sourceSets["main"].assets.srcDir(layout.buildDirectory.dir("generated/esplus/assets"))

tasks.named("preBuild").configure {
    dependsOn(syncContentScript)
}
