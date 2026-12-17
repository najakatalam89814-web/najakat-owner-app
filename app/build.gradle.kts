plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.najakat.express"
    compileSdk = 35

    val najakatApiBaseUrl = providers.gradleProperty("NAJAKAT_API_BASE_URL").orElse("").get()
        .replace("\\", "\\\\").replace("\"", "\\\"")

    defaultConfig {
        applicationId = "com.najakat.express"
        minSdk = 23
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"
        buildConfigField("String", "API_BASE_URL", "\"\${najakatApiBaseUrl}\"")
    }

    flavorDimensions += "audience"
    productFlavors {
        create("owner") {
            dimension = "audience"
            applicationId = "com.najakat.express.owner"
            resValue("string", "app_name", "Najakat Express Owner")
            buildConfigField("String", "APP_ROLE", "\"owner\"")
        }
        create("seller") {
            dimension = "audience"
            applicationId = "com.najakat.express.seller"
            resValue("string", "app_name", "Najakat Express Seller")
            buildConfigField("String", "APP_ROLE", "\"seller\"")
        }
        create("delivery") {
            dimension = "audience"
            applicationId = "com.najakat.express.delivery"
            resValue("string", "app_name", "Najakat Express Delivery")
            buildConfigField("String", "APP_ROLE", "\"delivery\"")
        }
        create("customer") {
            dimension = "audience"
            applicationId = "com.najakat.express.customer"
            resValue("string", "app_name", "Najakat Express")
            buildConfigField("String", "APP_ROLE", "\"customer\"")
        }
    }

    signingConfigs {
        create("release") {
            val releaseStoreFile = System.getenv("NAJAKAT_RELEASE_STORE_FILE")
            if (!releaseStoreFile.isNullOrBlank()) {
                storeFile = file(releaseStoreFile)
            }
            storePassword = System.getenv("NAJAKAT_RELEASE_STORE_PASSWORD")
            keyAlias = System.getenv("NAJAKAT_RELEASE_KEY_ALIAS")
            keyPassword = System.getenv("NAJAKAT_RELEASE_KEY_PASSWORD")
        }
    }

    buildTypes {
        getByName("release") {
            // Release signing is provided only by the protected release workflow.
            // Never use the debug key or a fallback key for production artifacts.
            signingConfig = signingConfigs.getByName("release")
            isMinifyEnabled = false
        }
    }

    buildFeatures {
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}
