plugins {
    id("com.android.application")
}

android {
    namespace = "dev.clak.client"
    compileSdk = 36

    defaultConfig {
        applicationId = "dev.clak.client"
        minSdk = 29
        targetSdk = 36
        versionCode = providers.gradleProperty("clakBuild").map(String::toInt).getOrElse(1)
        versionName = "1"
    }

    lint {
        warningsAsErrors = true
        disable += listOf("GradleDependency", "AndroidGradlePluginVersion", "OldTargetApi", "NewerVersionAvailable")
    }
}

dependencies {
    testImplementation("junit:junit:4.13.2")
    // Android's own is a stub outside a phone.
    testImplementation("org.json:json:20250517")
    // The other side, to speak with.
    testImplementation(project(":mcp"))
}
