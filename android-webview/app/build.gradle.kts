plugins {
    id("com.android.application")
}

android {
    namespace = "by.eschools.plus.webview"
    compileSdk = 35

    defaultConfig {
        applicationId = "by.eschools.plus.webview"
        minSdk = 24
        targetSdk = 35
        versionCode = 1110
        versionName = "1.11.0"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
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
    into(layout.buildDirectory.dir("generated/esplus/assets"))
}

android.sourceSets["main"].assets.srcDir(layout.buildDirectory.dir("generated/esplus/assets"))

tasks.named("preBuild").configure {
    dependsOn(syncContentScript)
}
