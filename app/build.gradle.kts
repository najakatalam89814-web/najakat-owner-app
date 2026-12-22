plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.najakat.express"
    compileSdk = 35

    val najakatApiBaseUrl = providers.gradleProperty("NAJAKAT_API_BASE_URL")
        .orElse(providers.environmentVariable("NAJAKAT_API_BASE_URL"))
        .orElse("").get()
        .replace("\\", "\\\\").replace("\"", "\\\"")
    val najakatVersionCode = providers.gradleProperty("NAJAKAT_VERSION_CODE").orElse("1").get().toInt()
    val najakatVersionName = providers.gradleProperty("NAJAKAT_VERSION_NAME").orElse("1.0.0").get()

    defaultConfig {
        applicationId = "com.najakat.express"
        minSdk = 23
        targetSdk = 35
        versionCode = najakatVersionCode
        versionName = najakatVersionName
        buildConfigField("String", "API_BASE_URL", "\"${najakatApiBaseUrl}\"")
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
            val storePath = System.getenv("NAJAKAT_UPLOAD_STORE_FILE")
            if (!storePath.isNullOrBlank()) storeFile = file(storePath)
            storePassword = System.getenv("NAJAKAT_UPLOAD_STORE_PASSWORD")
            keyAlias = System.getenv("NAJAKAT_UPLOAD_KEY_ALIAS")
            keyPassword = System.getenv("NAJAKAT_UPLOAD_KEY_PASSWORD")
        }
    }

    buildTypes {
        getByName("release") {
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

dependencies {
    implementation("com.google.android.gms:play-services-code-scanner:16.1.0")
    implementation("com.google.zxing:core:3.5.3")
}
