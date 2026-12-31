package com.najakat.express

import android.os.Handler
import android.os.Looper
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

/**
 * Small HTTPS-only API client shared by all four app flavors.
 * Callbacks are delivered on the Android main thread.
 * Access tokens are supplied by the caller and are never persisted here.
 */
class ApiHttpException(val statusCode: Int, message: String) : IOException(message)

object ApiClient {
    private val executor = Executors.newFixedThreadPool(2)
    private val mainHandler = Handler(Looper.getMainLooper())

    fun request(
        path: String,
        method: String = "GET",
        accessToken: String? = null,
        body: JSONObject? = null,
        headers: Map<String, String> = emptyMap(),
        callback: (Result<JSONObject>) -> Unit
    ) {
        executor.execute {
            val result = runCatching {
                val baseUrl = BuildConfig.API_BASE_URL.trim().trimEnd('/')
                require(baseUrl.isNotEmpty()) {
                    "Backend server is not configured yet. Please try again later."
                }
                val endpoint = URL("$baseUrl/api/v1/${path.trimStart('/')}")
                require(endpoint.protocol.equals("https", ignoreCase = true)) {
                    "A secure HTTPS backend address is required."
                }
                require(method in setOf("GET", "POST", "PATCH", "PUT", "DELETE")) {
                    "Unsupported API request method."
                }

                val connection = (endpoint.openConnection() as HttpURLConnection).apply {
                    requestMethod = method
                    // Never follow redirects for authenticated API calls. A redirect can
                    // change the destination host and must be handled as an explicit error.
                    instanceFollowRedirects = false
                    connectTimeout = 10000
                    readTimeout = 15000
                    setRequestProperty("Accept", "application/json")
                    headers.forEach { (name, value) -> setRequestProperty(name, value) }
                    if (accessToken != null) {
                        setRequestProperty("Authorization", "Bearer $accessToken")
                    }
                    if (body != null) {
                        doOutput = true
                        setRequestProperty("Content-Type", "application/json; charset=utf-8")
                    }
                }

                try {
                    if (body != null) {
                        connection.outputStream.use { output ->
                            output.write(body.toString().toByteArray(Charsets.UTF_8))
                        }
                    }

                    val statusCode = connection.responseCode
                    val responseStream = if (statusCode in 200..299) {
                        connection.inputStream
                    } else {
                        connection.errorStream
                    }
                    val responseText = responseStream?.bufferedReader(Charsets.UTF_8)?.use {
                        it.readText()
                    }.orEmpty()
                    val response = if (responseText.isBlank()) JSONObject() else JSONObject(responseText)

                    if (statusCode !in 200..299) {
                        val message = response.optString("message").ifBlank {
                            "Server request failed (HTTP $statusCode)."
                        }
                        throw ApiHttpException(statusCode, message)
                    }
                    response
                } finally {
                    connection.disconnect()
                }
            }

            mainHandler.post {
                callback(result)
            }
        }
    }

    fun isConfigured(): Boolean = BuildConfig.API_BASE_URL.startsWith("https://", ignoreCase = true)
}
