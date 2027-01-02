
        
            
package com.najakat.express

import android.app.Activity
import android.Manifest
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Looper
import android.os.Handler
import android.app.AlertDialog
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.speech.tts.TextToSpeech
import android.widget.Toast
import java.util.Locale
import android.view.Gravity
import android.view.View
import android.text.InputFilter
import android.text.InputType
import android.widget.EditText
import android.widget.ArrayAdapter
import android.widget.AutoCompleteTextView
import android.widget.Spinner
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.ImageView
import android.graphics.Bitmap
import com.google.zxing.BarcodeFormat
import com.google.zxing.qrcode.QRCodeWriter
import org.json.JSONObject
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.codescanner.GmsBarcodeScannerOptions
import com.google.mlkit.vision.codescanner.GmsBarcodeScanning

class MainActivity : Activity() {


    private val navy = Color.rgb(15, 31, 58)
    private val gold = Color.rgb(205, 166, 74)
    private val white = Color.WHITE
    private val backgroundColor = Color.rgb(246, 247, 250)
    private val muted = Color.rgb(105, 112, 125)
    private var accessToken: String? = null
    private var pendingPickupLocationCallback: ((Location?) -> Unit)? = null
    private val pickupLocationPermissionRequest = 741
    private var tutorTts: TextToSpeech? = null
    private var tutorTtsReady = false

    private data class MenuItem(
        val title: String,
        val description: String,
        val details: String
    )

    private data class ServiceAreaOption(val value: String, val label: String) {
        override fun toString(): String = label
    }

    private val purniaServiceAreas = listOf(
        ServiceAreaOption("Purnia East, Purnia", "पूर्णिया पूर्व"),
        ServiceAreaOption("Kasba, Purnia", "कसबा"),
        ServiceAreaOption("Amour, Purnia", "अमौर"),
        ServiceAreaOption("Baisa, Purnia", "बैसा"),
        ServiceAreaOption("Baisi, Purnia", "बैसी"),
        ServiceAreaOption("Banmankhi, Purnia", "बनमनखी"),
        ServiceAreaOption("Barhara Kothi, Purnia", "बरहरा कोठी"),
        ServiceAreaOption("Bhawanipur, Purnia", "भवानीपुर"),
        ServiceAreaOption("Dagarua, Purnia", "डगरुआ"),
        ServiceAreaOption("Dhamdaha, Purnia", "धमदाहा"),
        ServiceAreaOption("Jalalgarh, Purnia", "जलालगढ़"),
        ServiceAreaOption("Krityanand Nagar, Purnia", "कृत्यानंद नगर"),
        ServiceAreaOption("Rupauli, Purnia", "रूपौली"),
        ServiceAreaOption("Srinagar, Purnia", "श्रीनगर")
    )

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == pickupLocationPermissionRequest) {
            val callback = pendingPickupLocationCallback
            pendingPickupLocationCallback = null
            if (grantResults.isNotEmpty() && grantResults.any { it == PackageManager.PERMISSION_GRANTED }) {
                requestPickupLocationFix(callback)
            } else {
                callback?.invoke(null)
                Toast.makeText(this, "GPS अनुमति नहीं मिली। आप पता हाथ से भर सकते हैं।", Toast.LENGTH_LONG).show()
            }
        }
    }

    private fun capturePickupLocation(onCaptured: (Location?) -> Unit) {
        val fineGranted = checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
        val coarseGranted = checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
        if (!fineGranted && !coarseGranted) {
            pendingPickupLocationCallback = onCaptured
            requestPermissions(
                arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION),
                pickupLocationPermissionRequest
            )
            return
        }
        requestPickupLocationFix(onCaptured)
    }

    @Suppress("DEPRECATION")
    private fun requestPickupLocationFix(onCaptured: ((Location?) -> Unit)?) {
        if (onCaptured == null) return
        val manager = getSystemService(LOCATION_SERVICE) as LocationManager
        val providers = listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER)
            .filter { provider -> runCatching { manager.isProviderEnabled(provider) }.getOrDefault(false) }
        if (providers.isEmpty()) {
            onCaptured(null)
            Toast.makeText(this, "फोन में Location चालू करें और दोबारा कोशिश करें।", Toast.LENGTH_LONG).show()
            return
        }
        var completed = false
        val handler = Handler(Looper.getMainLooper())
        var listener: LocationListener? = null
        fun finish(location: Location?) {
            if (completed) return
            completed = true
            handler.removeCallbacksAndMessages(null)
            listener?.let { activeListener -> runCatching { manager.removeUpdates(activeListener) } }
            onCaptured(location)
        }
        listener = object : LocationListener {
            override fun onLocationChanged(location: Location) {
                val ageMillis = (System.currentTimeMillis() - location.time).coerceAtLeast(0L)
                val accuracyOk = !location.hasAccuracy() || location.accuracy <= 100f
                // Reject stale cached fixes and very imprecise readings; keep waiting for a better fix.
                if (ageMillis <= 120_000L && accuracyOk) {
                    finish(location)
                }
            }
            override fun onProviderEnabled(provider: String) = Unit
            override fun onProviderDisabled(provider: String) = Unit
            @Deprecated("Deprecated by Android")
            override fun onStatusChanged(provider: String?, status: Int, extras: android.os.Bundle?) = Unit
        }
        providers.forEach { provider ->
            listener?.let { activeListener -> runCatching { manager.requestSingleUpdate(provider, activeListener, Looper.getMainLooper()) } }
        }
        handler.postDelayed({
            finish(null)
            Toast.makeText(this, "GPS सिग्नल नहीं मिला। Location चालू करके दोबारा कोशिश करें।", Toast.LENGTH_LONG).show()
        }, 20000)
    }

    override fun onDestroy() {
        tutorTts?.stop()
        tutorTts?.shutdown()
        tutorTts = null
        tutorTtsReady = false
        super.onDestroy()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = navy
        window.navigationBarColor = navy
        accessToken = SessionStore.read(this)
        val savedToken = accessToken
        if (savedToken.isNullOrBlank()) {
            showLoginScreen()
        } else {
            validateSavedSession(savedToken)
        }
    }

    /**
     * Revalidate encrypted tokens with the backend before showing any role-specific screen.
     * This handles expired tokens and accounts disabled by an Owner while the app was closed.
     */
    private fun validateSavedSession(token: String) {
        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(dp(24), dp(24), dp(24), dp(24))
            setBackgroundColor(backgroundColor)
        }
        page.addView(makeText("सुरक्षित लॉगिन की जाँच हो रही है...", 16, navy, true, Gravity.CENTER))
        setContentView(page)

        ApiClient.request("auth/me", accessToken = token) { result ->
            // Ignore a late response if the user has already changed session state.
            if (accessToken != token) return@request
            result.fold(
                onSuccess = { response ->
                    val returnedRole = response.optJSONObject("user")?.optString("role")?.lowercase()
                    if (returnedRole == BuildConfig.APP_ROLE.lowercase()) {
                        showHome()
                    } else {
                        accessToken = null
                        SessionStore.clear(this@MainActivity)
                        showLoginScreen()
                    }
                },
                onFailure = { error ->
                    if (error is ApiHttpException && error.statusCode == 401) {
                        // Only a confirmed authentication failure should erase a saved session.
                        accessToken = null
                        SessionStore.clear(this@MainActivity)
                        showLoginScreen()
                    } else {
                        // A temporary network/server problem must not sign the user out.
                        val retryPage = LinearLayout(this@MainActivity).apply {
                            orientation = LinearLayout.VERTICAL
                            gravity = Gravity.CENTER
                            setPadding(dp(24), dp(24), dp(24), dp(24))
                            setBackgroundColor(backgroundColor)
                        }
                        retryPage.addView(
                            makeText(
                                "सर्वर से संपर्क नहीं हो पाया। आपका लॉगिन सुरक्षित है। इंटरनेट जाँचकर दोबारा प्रयास करें।",
                                16, navy, true, Gravity.CENTER
                            )
                        )
                        val retryButton = Button(this@MainActivity).apply {
                            text = "दोबारा प्रयास करें"
                            setOnClickListener { validateSavedSession(token) }
                        }
                        retryPage.addView(retryButton, itemParams())
                        val logoutButton = Button(this@MainActivity).apply {
                            text = "लॉगआउट"
                            setOnClickListener {
                                accessToken = null
                                SessionStore.clear(this@MainActivity)
                                showLoginScreen()
                            }
                        }
                        retryPage.addView(logoutButton, itemParams())
                        setContentView(retryPage)
                    }
                }
            )
        }
    }

    private fun getMenu(role: String): List<MenuItem> {
        return when (role.lowercase()) {
            "owner" -> listOf(
                MenuItem(
                    "Owner Control Center",
                    "कंपनी के जरूरी काम एक ही जगह से खोलें।",
                    "Owner के लिए सभी संचालन, भुगतान, मंजूरी और सुरक्षा स्क्रीन के सीधे रास्ते।"
                ),
                MenuItem(
                    "Parcel Management",
                    "कंपनी के सभी पार्सल का प्रबंधन।",
                    "यहाँ पार्सल की सूची, NRK Tracking ID, बुकिंग स्थिति, रद्दीकरण और शिकायतों का प्रबंधन होगा।"
                ),
                MenuItem(
                    "Packing Weight Review",
                    "Seller के वास्तविक वजन के अंतर की Owner जाँच।",
                    "बुकिंग वजन और Seller द्वारा दर्ज वास्तविक वजन की तुलना करें। जाँच से कीमत अपने-आप नहीं बदलेगी।"
                ),
                MenuItem(
                    "Refund Review",
                    "ग्राहकों के रिफंड अनुरोध की जाँच और निर्णय।",
                    "हर अनुरोध की रकम और कारण देखें। मंजूरी केवल समीक्षा रिकॉर्ड करेगी; इससे अपने-आप पैसा वापस नहीं जाएगा।"
                ),
                MenuItem(
                    "Owner Dashboard",
                    "आज की बुकिंग, भुगतान और काम की स्थिति।",
                    "कंपनी के पार्सल, भुगतान, लंबित मंजूरियाँ और रिपोर्ट का सारांश।"
                ),
                MenuItem(
                    "Hub Management",
                    "पार्सल प्राप्ति, स्कैनिंग, वजन और छँटाई।",
                    "हब पर हर पार्सल का QR स्कैन, वजन, पैकेज जाँच और आगे भेजने से पहले रिकॉर्ड रखा जाएगा।"
                ),
                MenuItem(
                    "Seller Management",
                    "Seller और पते की जाँच।",
                    "यहाँ दुकानदार और घर से काम करने वाले Seller का रजिस्ट्रेशन, पता और Owner approval प्रबंधित होगा।"
                ),
                MenuItem(
                    "Seller Pickup Review",
                    "Seller के दुकान/घर के Pickup पते की मंजूरी।",
                    "सिर्फ सक्रिय सत्यापित locality से जुड़े नए Pickup पते देखें। जाँच का कारण लिखकर मंजूर या अस्वीकार करें; हर निर्णय का ऑडिट रिकॉर्ड बनेगा।"
                ),
                MenuItem(
                    "Delivery Management",
                    "मंजूरी, पार्सल असाइनमेंट और डिलीवरी संचालन।",
                    "Delivery Partner की मंजूरी, सक्रिय Partner सूची, भुगतान-योग्य पार्सल का Pickup assignment, हब संचालन और डिलीवरी OTP के लिए Owner के सभी संचालन शॉर्टकट।"
                ),
                MenuItem(
                    "Approved Delivery Partners",
                    "सक्रिय और Owner-मंजूर Delivery Partner की सूची।",
                    "सेवा क्षेत्र के अनुसार मंजूर Delivery Partner और उनके सक्रिय पार्सल देखें।"
                ),
                MenuItem(
                    "Issue Delivery OTP",
                    "ग्राहक को देने के लिए सुरक्षित OTP जारी करें।",
                    "डिलीवरी पार्टनर के पार्सल के लिए Owner यहाँ एक बार उपयोग होने वाला OTP जारी करेगा।"
                ),
                MenuItem(
                    "Wallet & Ledger",
                    "कंपनी की कमाई और सेटलमेंट का समेकित हिसाब।",
                    "Owner सभी दर्ज payout ledger entries और स्थिति देखेगा। यह बैंक बैलेंस नहीं है।"
                ),
                MenuItem(
                    "Payments & Reports",
                    "Cash, UPI, कमीशन और भुगतान का हिसाब।",
                    "यहाँ Cash और UPI भुगतान, कंपनी कमीशन, Seller भुगतान, Delivery Partner की कमाई और रिपोर्ट दिखाई जाएगी।"
                ),
                MenuItem(
                    "Payment Register",
                    "हर भुगतान की स्थिति और लेन-देन हिसाब।",
                    "भुगतान रिकॉर्ड को स्थिति और माध्यम के अनुसार देखें। यह केवल पढ़ने और मिलान के लिए है; यहाँ से भुगतान या रिफंड नहीं भेजा जाएगा।"
                ),
                MenuItem(
                    "Pricing & Commission Settings",
                    "पार्सल की कीमत और कंपनी कमीशन की व्यवस्था।",
                    "यहाँ बेस चार्ज, दूरी, वजन, हैंडलिंग, पैकिंग और कमीशन की दरें Owner तय करेगा। AI की सुझाई कीमत और Owner की कीमत अलग दर्ज होंगी। अंतिम मंजूरी के बाद ही ग्राहक को कीमत दिखाई जाएगी। यह स्क्रीन HTTPS Backend से दरें लोड और सुरक्षित करती है। Backend सर्वर सेट न होने पर सुविधा उपलब्ध नहीं होगी।"
                ),
                MenuItem(
                    "Serviceable Localities",
                    "गाँव, मोहल्ला, प्रखंड, पोस्ट ऑफिस और PIN का सत्यापन।",
                    "नया इलाका पहले लंबित रहेगा। सत्यापन स्रोत और तारीख दर्ज करने के बाद ही बुकिंग के लिए सक्रिय होगा।"
                ),
                MenuItem(
                    "Owner Activity Log",
                    "Owner द्वारा की गई कार्रवाइयों का सुरक्षित रिकॉर्ड।",
                    "लॉगिन, मंजूरी, भुगतान, पार्सल और अन्य दर्ज प्रशासनिक गतिविधियों का रिकॉर्ड देखें।"
                ),
                MenuItem(
                    "Owner AI Manager",
                    "Owner के लिए अलग AI प्रबंधन सुविधा।",
                    "यह सुविधा केवल Owner के लिए होगी। महत्वपूर्ण कार्रवाई से पहले आपकी पुष्टि ली जाएगी और गतिविधियों का रिकॉर्ड रखा जाएगा।"
                ),
                MenuItem(
                    "Support Cases",
                    "ग्राहक, Seller और Delivery की सहायता रिक्वेस्ट।",
                    "सभी सहायता रिक्वेस्ट देखें, जाँच की स्थिति बदलें और कार्रवाई का ऑडिट रिकॉर्ड रखें।"
                )
            )

            "seller" -> listOf(
                MenuItem(
                    "Pickup Address",
                    "अपना Pickup पता दर्ज करें।",
                    "पार्सल लेने के लिए सही पता और संपर्क जानकारी दर्ज करें।"
                ),
                MenuItem(
                    "Parcel Booking",
                    "पार्सल की जानकारी दर्ज करें।",
                    "पार्सल का नाम, विवरण, वजन, ग्राहक का पता और जरूरी जानकारी दर्ज की जाएगी।"
                ),
                MenuItem(
                    "Packing & Weight",
                    "पैकिंग और वजन की जानकारी।",
                    "पार्सल को सुरक्षित पैक करें। हब पर वजन और पैकेज की जाँच होगी।"
                ),
                MenuItem(
                    "My Parcel Bookings",
                    "आपकी बुक की गई सभी पार्सल सूची।",
                    "आपके Seller खाते से बुक किए गए पार्सल और उनकी मौजूदा स्थिति यहाँ दिखाई जाएगी।"
                ),
                MenuItem(
                    "Parcel Tracking",
                    "NRK Tracking ID से स्थिति देखें।",
                    "हर पार्सल की स्थिति Tracking ID से देखी जा सकेगी।"
                ),
                MenuItem(
                    "Wallet & Earnings",
                    "आपकी कमाई और सेटलमेंट का हिसाब।",
                    "यहाँ केवल आपके खाते की दर्ज कमाई और भुगतान स्थिति दिखाई जाएगी।"
                ),
                MenuItem(
                    "Payments",
                    "कमीशन और भुगतान का हिसाब।",
                    "Seller अपने पार्सल, कंपनी कमीशन और भुगतान का हिसाब देख सकेगा।"
                ),
                MenuItem(
                    "Seller Tutor",
                    "हिंदी और उर्दू प्रशिक्षण।",
                    "ऐप चलाने, बुकिंग, पैकिंग, Pickup, Tracking और भुगतान का प्रशिक्षण मिलेगा।"
                )
            )

            "delivery" -> listOf(
                MenuItem(
                    "My Delivery Tasks",
                    "आपको दिए गए पार्सल और कार्य।",
                    "Delivery Partner को सौंपे गए पार्सल और उनके पते यहाँ दिखेंगे।"
                ),
                MenuItem(
                    "Pickup Verification",
                    "Pickup के समय पार्सल की जाँच।",
                    "Pickup के समय पार्सल और उसकी जानकारी की पुष्टि की जाएगी।"
                ),
                MenuItem(
                    "Hub Scanning",
                    "हब पर पार्सल जमा और स्कैन करें।",
                    "हब पर पार्सल जमा करते समय QR स्कैन करके रिकॉर्ड बनाना जरूरी होगा।"
                ),
                MenuItem(
                    "Delivery Verification",
                    "OTP से डिलीवरी की पुष्टि।",
                    "ग्राहक से OTP लेकर डिलीवरी पूरी होने की पुष्टि की जाएगी।"
                ),
                MenuItem(
                    "Delivery History",
                    "पूरे किए गए डिलीवरी कार्य।",
                    "पहले किए गए डिलीवरी कार्यों का रिकॉर्ड यहाँ दिखेगा।"
                ),
                MenuItem(
                    "Wallet & Earnings",
                    "आपकी कमाई और सेटलमेंट का हिसाब।",
                    "यहाँ केवल आपके खाते की दर्ज कमाई और भुगतान स्थिति दिखाई जाएगी।"
                ),
                MenuItem(
                    "My Earnings",
                    "डिलीवरी भुगतान का हिसाब।",
                    "पूरी की गई डिलीवरी और मिलने वाले भुगतान का हिसाब यहाँ होगा।"
                ),
                MenuItem(
                    "Help & Support",
                    "समस्या होने पर सहायता।",
                    "पार्सल या डिलीवरी में समस्या होने पर सहायता की जानकारी मिलेगी।"
                )
            )

            else -> listOf(
                MenuItem(
                    "Book a Parcel",
                    "अपने पार्सल की बुकिंग करें।",
                    "भेजने वाले और पाने वाले का पता, पार्सल का विवरण और वजन दर्ज करके बुकिंग की जा सकेगी।"
                ),
                MenuItem(
                    "Parcel Tracking",
                    "NRK Tracking ID से स्थिति देखें।",
                    "अपनी NRK Tracking ID डालकर पार्सल की स्थिति देख सकेंगे।"
                ),
                MenuItem(
                    "Pickup & Delivery",
                    "Pickup और Delivery की जानकारी।",
                    "Pickup और Delivery से जुड़ी जानकारी यहाँ दिखाई जाएगी।"
                ),
                MenuItem(
                    "Wallet & Payments",
                    "आपके पार्सल भुगतान और रिफंड का हिसाब।",
                    "यह जमा या खर्च करने योग्य बैलेंस नहीं है; केवल दर्ज भुगतान और सफल रिफंड दिखेंगे।"
                ),
                MenuItem(
                    "Payment",
                    "Cash और UPI भुगतान।",
                    "भुगतान के लिए Cash और UPI विकल्प रखे जाएँगे।"
                ),
                MenuItem(
                    "Scan UPI QR",
                    "दुकानदार या भुगतान QR को सुरक्षित तरीके से स्कैन करें।",
                    "QR से UPI ID, प्राप्तकर्ता और दिखाई गई राशि पढ़कर पुष्टि स्क्रीन दिखाई जाएगी। स्कैन करने मात्र से भुगतान नहीं होगा।"
                ),
                MenuItem(
                    "Booking History",
                    "पुरानी बुकिंग का रिकॉर्ड।",
                    "पहले किए गए पार्सल बुकिंग का रिकॉर्ड यहाँ दिखेगा।"
                ),
                MenuItem(
                    "Help & Support",
                    "पार्सल से जुड़ी सहायता।",
                    "बुकिंग, Pickup, Delivery या शिकायत के लिए सहायता मिलेगी।"
                )
            )
        }
    }

    private fun showHome() {
        val role = BuildConfig.APP_ROLE

        val title = when (role.lowercase()) {
            "owner" -> "OWNER APP"
            "seller" -> "SELLER APP"
            "delivery" -> "DELIVERY APP"
            else -> "CUSTOMER APP"
        }

        val subtitle = when (role.lowercase()) {
            "owner" -> "NAJAKAT EXPRESS कंपनी का प्रबंधन"
            "seller" -> "अपने पार्सल और दुकान का प्रबंधन करें"
            "delivery" -> "NAJAKAT EXPRESS Delivery Partner"
            else -> "आपका पार्सल, आपकी सुविधा"
        }

        val scroll = ScrollView(this).apply {
            setBackgroundColor(backgroundColor)
            isFillViewport = true
        }

        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(22), dp(20), dp(30))
        }

        scroll.addView(page)
        addHeader(page, title)

        page.addView(
            makeText(subtitle, 15, muted, false, Gravity.CENTER).apply {
                setPadding(0, dp(18), 0, dp(18))
            }
        )

        page.addView(
            makeText("PARCEL DELIVERY SERVICES", 16, navy, true).apply {
                setPadding(0, dp(5), 0, dp(12))
            }
        )

        page.addView(Button(this).apply {
            text = "वीडियो सहायता / ویڈیو مدد"
            setTextColor(white)
            backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
            setOnClickListener { showContextualHelpScreen() }
        }, itemParams())

        page.addView(Button(this).apply {
            text = "सभी धुनें सुनें"
            setTextColor(white)
            backgroundTintList = android.content.res.ColorStateList.valueOf(gold)
            setOnClickListener { showSoundPreviewScreen() }
        }, itemParams())

        page.addView(Button(this).apply {
            text = "NAJAKAT EXPRESS साझा करें"
            setTextColor(white)
            backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
            setOnClickListener {
                val shareText = "NAJAKAT EXPRESS – पार्सल डिलीवरी सेवा।\nपार्सल भेजने या सेवा की उपलब्धता जानने के लिए संपर्क करें: 8095915180\nकृपया अपने इलाके में सेवा उपलब्ध होने की पुष्टि पहले कर लें।"
                val sendIntent = android.content.Intent(android.content.Intent.ACTION_SEND).apply {
                    type = "text/plain"
                    putExtra(android.content.Intent.EXTRA_SUBJECT, "NAJAKAT EXPRESS")
                    putExtra(android.content.Intent.EXTRA_TEXT, shareText)
                }
                startActivity(android.content.Intent.createChooser(sendIntent, "NAJAKAT EXPRESS साझा करें"))
            }
        }, itemParams())

        getMenu(role).forEachIndexed { index, item ->
            val card = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(dp(16), dp(15), dp(16), dp(15))
                background = rounded(white, 14)
                isClickable = true
                isFocusable = true
                elevation = dp(2).toFloat()

                setOnClickListener {
                    showDetail(item)
                }
            }

            card.addView(
                makeText("${index + 1}. ${item.title}", 16, navy, true)
            )

            card.addView(
                makeText(item.description, 14, muted, false).apply {
                    setPadding(0, dp(7), 0, 0)
                }
            )

            page.addView(card, itemParams())
        }

        page.addView(
            makeText(
                "यह टेस्ट संस्करण है। बुकिंग, ट्रैकिंग और कुछ मुख्य काम उपलब्ध हैं; जिन मेनू पर केवल जानकारी दिखाई जाती है, उनकी वास्तविक सुविधा अभी तैयार की जा रही है।",
                13,
                muted,
                false,
                Gravity.CENTER
            ).apply {
                setPadding(dp(8), dp(18), dp(8), dp(8))
            }
        )

        val logoutButton = Button(this).apply {
            text = "लॉगआउट"
            setTextColor(white)
            backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
            setOnClickListener {
                accessToken = null
                SessionStore.clear(this@MainActivity)
                showLoginScreen()
            }
        }
        page.addView(logoutButton, itemParams())

        setContentView(scroll)
    }

    /**
     * Role-scoped, contextual learning while approved video assets are being prepared.
     * No fake video URLs are shown and no video is autoplayed.
     */

    private fun addContextualHelp(page: LinearLayout, title: String, message: String) {
        val helpButton = Button(this).apply {
            text = "इस पेज की मदद / निर्देश"
            setTextColor(navy)
            backgroundTintList = android.content.res.ColorStateList.valueOf(gold)
            setOnClickListener {
                AlertDialog.Builder(this@MainActivity)
                    .setTitle(title)
                    .setMessage(message)
                    .setNegativeButton("बंद करें", null)
                    .setPositiveButton("निर्देश सुनें") { _, _ ->
                        speakHelpText(message, "hi")
                    }
                    .show()
            }
        }
        page.addView(helpButton, itemParams())
    }

    private fun showContextualHelpScreen() {
        val role = BuildConfig.APP_ROLE.lowercase()
        val topics = when (role) {
            "owner" -> listOf(
                "पार्सल प्रबंधन" to "Owner पार्सल की स्थिति, Tracking ID और लंबित काम जाँचें। किसी भी भुगतान या रिफंड का निर्णय करने से पहले विवरण और रिकॉर्ड मिलाएँ।",
                "डिलीवरी पार्टनर" to "सिर्फ सक्रिय और Owner-मंजूर Delivery Partner को काम दें। सेवा क्षेत्र और सक्रिय पार्सल की संख्या देखकर असाइनमेंट करें।",
                "हब संचालन" to "हब पर पार्सल का QR स्कैन करें, वजन और पैकेज की स्थिति दर्ज करें। समस्या वाले पार्सल को जाँच के लिए रोकें।",
                "Cash और UPI मिलान" to "Cash प्राप्ति का रिकॉर्ड रखें। UPI भुगतान तभी प्राप्त मानें जब वास्तविक बैंक या अधिकृत भुगतान रिकॉर्ड से पुष्टि हो। स्क्रीनशॉट अकेला भुगतान प्रमाण नहीं है।",
                "Seller मंजूरी" to "Seller का नाम, संपर्क और Pickup पता जाँचें। जरूरी जाँच पूरी होने के बाद ही खाता सक्रिय करें।"
            )
            "seller" -> listOf(
                "Seller खाता और Pickup पता" to "अपना सही नाम, मोबाइल और Pickup पता दर्ज करें। Owner की मंजूरी से पहले Seller सुविधाएँ सीमित रह सकती हैं।",
                "पार्सल बुकिंग" to "पार्सल का सही विवरण, वजन और पाने वाले का पता भरें। गलत या अधूरी जानकारी से देरी हो सकती है।",
                "पैकिंग और हब" to "सामान को मजबूत पैकिंग में रखें, पुराना लेबल हटाएँ और पार्सल हब पर जमा करते समय स्कैन की पुष्टि लें।",
                "भुगतान और हिसाब" to "ग्राहक से तय CASH या UPI QR माध्यम से भुगतान लें। भुगतान की पुष्टि और Seller की कमाई का रिकॉर्ड ऐप में जाँचें।"
            )
            "delivery" -> listOf(
                "काम स्वीकार करना" to "सिर्फ ऐप में आपको सौंपे गए पार्सल का काम करें। पता और निर्देश ध्यान से पढ़ें।",
                "Pickup और Hub Scan" to "पार्सल की Tracking ID मिलाएँ, पैकेज की हालत देखें और हब पर QR स्कैन/हैंडओवर की पुष्टि करें।",
                "ग्राहक को डिलीवरी" to "सही प्राप्तकर्ता को पार्सल दें। ऐप के अधिकृत तरीके से OTP सत्यापित करें। ग्राहक से OTP किसी और को बताने के लिए न कहें।",
                "समस्या और कमाई" to "पता न मिले या ग्राहक उपलब्ध न हो तो ऐप में सही कारण दर्ज करें। पूरी हुई डिलीवरी और भुगतान का हिसाब Earnings में देखें।",
                "KYC सुरक्षा" to "अपना OTP, पासवर्ड या बायोमेट्रिक किसी कर्मचारी या चैट में साझा न करें। केवल ऐप में दिखाए गए स्वीकृत सुरक्षित सत्यापन चरण अपनाएँ।"
            )
            else -> listOf(
                "खाता और पता" to "अपना सही मोबाइल और Pickup तथा Delivery पता भरें। सेवा उपलब्धता की पुष्टि ऐप करेगा।",
                "पार्सल बुक करना" to "सही पार्सल विवरण, वजन और पाने वाले का पता दें। फिलहाल केवल अनुमत गैर-नाशवान सामान भेजें।",
                "भुगतान" to "भुगतान के लिए केवल CASH या कंपनी द्वारा दिखाया गया UPI QR उपयोग करें। किसी निजी UPI ID पर भुगतान न करें।",
                "Tracking और सहायता" to "बुकिंग के बाद NRK Tracking ID सुरक्षित रखें। पार्सल की स्थिति देखने और समस्या बताने के लिए ऐप के विकल्प उपयोग करें।",
                "KYC और Aadhaar सुरक्षा" to "साधारण पार्सल बुकिंग के लिए Aadhaar अपने-आप जरूरी नहीं है। कोई भी Aadhaar OTP, पासवर्ड या बायोमेट्रिक किसी व्यक्ति या चैट में साझा न करें।"
            )
        }

        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(22), dp(20), dp(28))
            setBackgroundColor(backgroundColor)
        }
        addHeader(page, "Help & Learning")
        page.addView(makeText(
            "अपना काम चुनें। हर विषय के लिए आसान निर्देश और सुनने की सुविधा उपलब्ध है।",
            14, muted, false
        ).apply { setPadding(0, dp(12), 0, dp(14)) })

        page.addView(makeText(
            "वीडियो अभी तैयार किए जा रहे हैं। कोई नकली वीडियो लिंक नहीं दिखाया जाएगा। वीडियो उपलब्ध होने तक नीचे लिखित और आवाज़ में सहायता लें।",
            14, navy, true
        ).apply {
            setPadding(dp(12), dp(12), dp(12), dp(12))
            background = rounded(white, 12)
        }, itemParams())

        var selectedLanguage = "hi"
        topics.forEach { topic ->
            val card = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(dp(14), dp(12), dp(14), dp(12))
                background = rounded(white, 12)
            }
            card.addView(makeText(topic.first, 16, navy, true))
            card.addView(makeText(topic.second, 14, muted, false).apply {
                setPadding(0, dp(7), 0, dp(8))
            })
            card.addView(Button(this).apply {
                text = "निर्देश सुनें"
                setOnClickListener { speakHelpText(topic.second, selectedLanguage) }
            })
            page.addView(card, itemParams())
        }

        page.addView(Button(this).apply {
            text = "भाषा चुनें: हिंदी"
            setOnClickListener {
                AlertDialog.Builder(this@MainActivity)
                    .setTitle("सहायता की भाषा")
                    .setItems(arrayOf("हिंदी", "اردو")) { _, which ->
                        selectedLanguage = if (which == 0) "hi" else "ur"
                        text = if (which == 0) "भाषा चुनें: हिंदी" else "زبان منتخب کریں: اردو"
                    }.show()
            }
        }, itemParams())
        page.addView(Button(this).apply {
            text = "मुख्य पेज पर वापस जाएँ"
            setOnClickListener { showHome() }
        }, itemParams())
        setContentView(ScrollView(this).apply {
            isFillViewport = true
            addView(page)
        })
    }

    private fun speakHelpText(message: String, language: String) {
        val locale = if (language == "ur") Locale("ur", "IN") else Locale("hi", "IN")
        val existing = tutorTts
        if (existing != null && tutorTtsReady) {
            val availability = existing.setLanguage(locale)
            if (availability == TextToSpeech.LANG_MISSING_DATA ||
                availability == TextToSpeech.LANG_NOT_SUPPORTED) {
                Toast.makeText(this, "इस भाषा की आवाज़ आपके फोन में उपलब्ध नहीं है।", Toast.LENGTH_LONG).show()
                return
            }
            existing.speak(message, TextToSpeech.QUEUE_FLUSH, null, "najakat-help")
            return
        }
        tutorTts?.shutdown()
        tutorTtsReady = false
        tutorTts = TextToSpeech(this) { status ->
            if (status == TextToSpeech.SUCCESS) {
                val engine = tutorTts
                val availability = engine?.setLanguage(locale) ?: TextToSpeech.LANG_NOT_SUPPORTED
                if (availability == TextToSpeech.LANG_MISSING_DATA ||
                    availability == TextToSpeech.LANG_NOT_SUPPORTED) {
                    Toast.makeText(this, "इस भाषा की आवाज़ आपके फोन में उपलब्ध नहीं है।", Toast.LENGTH_LONG).show()
                } else {
                    tutorTtsReady = true
                    engine?.speak(message, TextToSpeech.QUEUE_FLUSH, null, "najakat-help")
                }
            } else {
                Toast.makeText(this, "आवाज़ सहायता शुरू नहीं हो सकी। लिखित निर्देश पढ़ें।", Toast.LENGTH_LONG).show()
            }
        }
    }

    /**
     * Honest launch state: no AI provider is configured and no assistant request is sent.
     * This screen is reachable only from the Owner role's menu.
     */
    private fun showOwnerAiManagerUnavailableScreen() {
        if (BuildConfig.APP_ROLE != "owner") {
            showHome()
            return
        }

        val scroll = ScrollView(this).apply {
            setBackgroundColor(backgroundColor)
            isFillViewport = true
        }
        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(22), dp(20), dp(30))
        }
        scroll.addView(page)
        addHeader(page, "Owner AI Manager")

        val statusCard = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(18), dp(18), dp(18), dp(18))
            background = rounded(white, 14)
            elevation = dp(2).toFloat()
        }
        statusCard.addView(
            makeText("AI Manager की तैयारी चल रही है", 19, navy, true)
        )
        statusCard.addView(
            makeText(
                "अभी AI प्रदाता या माइक्रोफोन सेवा चालू नहीं है। यह स्क्रीन तैयारी और सुरक्षा जानकारी के लिए है; अभी कोई AI जवाब, कॉल या बाहरी अनुरोध नहीं भेजा जाता।",
                15,
                muted,
                false
            ).apply { setPadding(0, dp(12), 0, dp(4)) }
        )
        page.addView(statusCard, itemParams())

        page.addView(
            makeText("तैयार की जाने वाली आवाज़ सुविधाएँ", 16, navy, true)
                .apply { setPadding(0, dp(18), 0, dp(8)) }
        )
        page.addView(
            makeText(
                "• Owner बोलकर हिंदी या उर्दू में सवाल पूछ सकेंगे।\n" +
                    "• AI का जवाब आवाज़ और लिखित संदेश—दोनों में मिलेगा।\n" +
                    "• पुरुष और महिला आवाज़ चुनने का विकल्प रहेगा।\n" +
                    "• Owner ऑर्डर, पार्सल, भुगतान, कमाई और दैनिक रिपोर्ट पूछ सकेंगे।\n" +
                    "• जरूरत पड़ने पर AI बात को Owner तक वापस भेजेगा और पुष्टि माँगेगा।\n" +
                    "• आवाज़ की सुविधा फोन और चुने गए प्रदाता की उपलब्ध भाषा/आवाज़ पर निर्भर होगी।",
                14,
                muted,
                false
            ).apply { setPadding(dp(4), 0, dp(4), dp(4)) }
        )

        page.addView(
            makeText("सुरक्षा और अनुमति", 16, navy, true)
                .apply { setPadding(0, dp(18), 0, dp(8)) }
        )
        page.addView(
            makeText(
                "• यह सुविधा केवल Owner खाते में दिखाई देगी।\n" +
                    "• माइक्रोफोन की Android अनुमति आपसे अलग से माँगी जाएगी; बिना अनुमति आवाज़ नहीं सुनी जाएगी।\n" +
                    "• AI प्रदाता/API चालू करने से पहले उसकी डेटा गोपनीयता, डेटा कहाँ जाएगा और कितने समय रखा जाएगा—यह समझाकर मंजूरी ली जाएगी।\n" +
                    "• कोई भुगतान वाली सेवा चालू करने से पहले मासिक खर्च की सीमा, खर्च चेतावनी और बंद करने का विकल्प तय होगा; आपकी मंजूरी जरूरी होगी।\n" +
                    "• हिंदी/उर्दू बोलने-सुनने और पुरुष/महिला आवाज़ के विकल्प अलग से जाँचे और मंजूर किए जाएँगे।\n" +
                    "• आवाज़ की सुविधा में डिफ़ॉल्ट रूप से बैकग्राउंड सुनना या मूल रिकॉर्डिंग जमा रखना नहीं होगा।\n" +
                    "• भुगतान, रिफंड, मंजूरी या पार्सल में बदलाव से पहले कार्रवाई आपको दिखाकर पुष्टि ली जाएगी।\n" +
                    "• पासवर्ड, OTP और बैंक गोपनीय जानकारी AI को नहीं भेजी जाएगी।\n" +
                    "• हर प्रस्ताव, आपकी मंजूरी/मनाही और परिणाम का सुरक्षित रिकॉर्ड रखा जाएगा।\n" +
                    "• अभी कोई बाहरी AI अनुरोध, रिकॉर्डिंग या शुल्क सक्रिय नहीं है।",
                14,
                muted,
                false
            ).apply { setPadding(dp(4), 0, dp(4), dp(18)) }
        )

        val backButton = Button(this).apply {
            text = "मुख्य पेज पर वापस जाएँ"
            setTextColor(white)
            backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
            setOnClickListener { showHome() }
        }
        page.addView(backButton, itemParams())
        setContentView(scroll)
    }

    private fun showWalletScreen() {
        val token = accessToken
        if (token.isNullOrBlank()) { showLoginScreen(); return }
        val page = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(20), dp(20), dp(20), dp(28)); setBackgroundColor(backgroundColor) }
        val scroll = ScrollView(this).apply { addView(page) }
        addHeader(page, "Wallet & Ledger")
        page.addView(makeText("सुरक्षित हिसाब लोड हो रहा है...", 14, muted, false))
        setContentView(scroll)
        ApiClient.request("wallet?limit=50&offset=0", accessToken = token) { result ->
            if (accessToken != token) return@request
            page.removeAllViews()
            addHeader(page, "Wallet & Ledger")
            page.addView(makeText("यह हिसाब है, बैंक बैलेंस या खर्च करने योग्य वॉलेट नहीं।", 14, muted, false))
            result.fold(
                onSuccess = { response ->
                    val wallet = response.optJSONObject("wallet")
                    if (wallet == null) {
                        page.addView(makeText("वॉलेट जानकारी उपलब्ध नहीं है।", 15, navy, true))
                    } else {
                        val role = BuildConfig.APP_ROLE.lowercase()
                        val summary = when (role) {
                            "customer" -> listOf("जमा भुगतान" to wallet.optLong("paidAmountPaise"), "लंबित भुगतान" to wallet.optLong("pendingAmountPaise"), "सफल रिफंड" to wallet.optLong("verifiedRefundAmountPaise"))
                            "seller", "delivery" -> listOf("लंबित कमाई" to wallet.optLong("pendingEarningsPaise"), "मंजूर कमाई" to wallet.optLong("approvedEarningsPaise"), "भुगतान हो चुका" to wallet.optLong("settledAmountPaise"), "वापस समायोजित" to wallet.optLong("reversedAmountPaise"))
                            else -> emptyList()
                        }
                        summary.forEach { (label, paise) -> page.addView(makeText(label + ": ₹" + String.format(java.util.Locale.ROOT, "%.2f", paise / 100.0), 16, navy, true).apply { setPadding(0, dp(9), 0, dp(9)) }) }
                        if (role == "owner") {
                            val totals = wallet.optJSONArray("totalsByStatusAndType")
                            if (totals != null) for (i in 0 until totals.length()) {
                                val item = totals.optJSONObject(i) ?: continue
                                val amount = item.optLong("amount_paise") / 100.0
                                val line = item.optString("entry_type") + " • " + item.optString("status") + " • ₹" + String.format(java.util.Locale.ROOT, "%.2f", amount) + " (" + item.optInt("entries") + " रिकॉर्ड)"
                                page.addView(makeText(line, 14, navy, true).apply { setPadding(0, dp(7), 0, dp(7)) })
                            }
                        }
                        page.addView(makeText("लेन-देन / कमाई का रिकॉर्ड", 17, navy, true).apply { setPadding(0, dp(18), 0, dp(8)) })
                        val entries = wallet.optJSONArray("entries")
                        if (entries == null || entries.length() == 0) page.addView(makeText("अभी कोई रिकॉर्ड उपलब्ध नहीं है।", 14, muted, false))
                        else for (i in 0 until entries.length()) {
                            val entry = entries.optJSONObject(i) ?: continue
                            val amount = entry.optLong("amount_paise") / 100.0
                            val kind = if (role == "customer") entry.optString("entry_type") + " • " + entry.optString("tracking_id") + " • " + entry.optString("status") else entry.optString("entry_type") + " • " + entry.optString("status")
                            page.addView(makeText(kind + "\n₹" + String.format(java.util.Locale.ROOT, "%.2f", amount), 14, navy, false).apply { setPadding(dp(12), dp(12), dp(12), dp(12)); background = rounded(white, 10) }, itemParams())
                        }
                        page.addView(makeText(wallet.optString("message"), 13, muted, false).apply { setPadding(0, dp(12), 0, dp(8)) })
                    }
                },
                onFailure = { error -> page.addView(makeText("वॉलेट हिसाब नहीं खुला: " + (error.message ?: "सर्वर से संपर्क नहीं हुआ"), 14, navy, true)) }
            )
            page.addView(Button(this).apply { text = "मुख्य पेज पर वापस जाएँ"; setOnClickListener { showHome() } }, itemParams())
        }
    }
    private fun showDetail(item: MenuItem) {
        if (item.title.startsWith("Wallet")) { showWalletScreen(); return }
        if (BuildConfig.APP_ROLE == "owner" && item.title == "Owner Control Center") {
            showOwnerControlCenterScreen()
            return
        }
        if (BuildConfig.APP_ROLE == "owner" && item.title == "Refund Review") {
            showOwnerRefundReviewScreen()
            return
        }
        if (BuildConfig.APP_ROLE == "owner" && item.title == "Owner AI Manager") {
            showOwnerAiManagerUnavailableScreen()
            return
        }
        if (BuildConfig.APP_ROLE == "owner" && item.title == "Serviceable Localities") {
            showOwnerServiceableLocalitiesScreen()
            return
        }
        if (BuildConfig.APP_ROLE == "owner" && item.title == "Seller Pickup Review") {
            showOwnerSellerPickupReviewScreen()
            return
        }
        if (BuildConfig.APP_ROLE == "owner" && item.title == "Owner Activity Log") {
            showOwnerActivityLogScreen()
            return
        }
        if (item.title == "Help & Support" || (BuildConfig.APP_ROLE == "owner" && item.title == "Support Cases")) {
            showSupportScreen()
            return
        }
        if (BuildConfig.APP_ROLE == "customer" && item.title == "Product Catalog & Cart") {
            val token = accessToken
            if (token.isNullOrBlank()) {
                AlertDialog.Builder(this)
                    .setTitle("लॉगिन जरूरी है")
                    .setMessage("कृपया दोबारा लॉगिन करें।")
                    .setPositiveButton("ठीक है", null)
                    .show()
            } else {
                CustomerCatalogScreen(this, token) { showHome() }.show()
            }
            return
        }
        if (item.title == "Parcel Tracking") {
            showTrackingPage()
            return
        }
        if ((BuildConfig.APP_ROLE == "customer" && item.title == "Book a Parcel") ||
            (BuildConfig.APP_ROLE == "seller" && item.title == "Parcel Booking")) {
            showBookingScreen()
            return
        }
        if (BuildConfig.APP_ROLE == "customer" && item.title == "Scan UPI QR") {
            showCustomerUpiQrScanner()
            return
        }
        if (BuildConfig.APP_ROLE == "customer" && item.title == "Booking History") {
            showCustomerBookingsScreen()
            return
        }
        if (BuildConfig.APP_ROLE == "customer" && item.title == "Pickup & Delivery") {
            showCustomerDeliveryOverviewScreen()
            return
        }
        if (BuildConfig.APP_ROLE == "customer" && item.title == "Payment") {
            showCustomerPaymentOverviewScreen()
            return
        }
        if (BuildConfig.APP_ROLE == "seller" && item.title == "Parcel Booking") {
            showBookingScreen()
            return
        }
        if (BuildConfig.APP_ROLE == "seller" && item.title == "Parcel Tracking") {
            showTrackingPage()
            return
        }
        if (BuildConfig.APP_ROLE == "seller" && item.title == "My Parcel Bookings") {
            showSellerParcelsScreen()
            return
        }
        if (BuildConfig.APP_ROLE == "seller" && item.title == "Online Order Management") {
            showSellerCatalogOrdersScreen()
            return
        }
        if (BuildConfig.APP_ROLE == "seller" && item.title == "Payments") {
            showSellerPaymentsScreen()
            return
        }
        if (BuildConfig.APP_ROLE == "seller" && item.title == "Seller Tutor") {
            showSellerTutorScreen()
            return
        }
        if (BuildConfig.APP_ROLE == "seller" && item.title == "Pickup Address") {
            showSellerPickupAddressScreen()
            return
        }
        if (BuildConfig.APP_ROLE == "seller" && item.title == "Packing & Weight") {
            showSellerPackingScreen()
            return
        }
        if (BuildConfig.APP_ROLE == "delivery" && item.title == "My Delivery Tasks") {
            showDeliveryTasks()
            return
        }
        if (BuildConfig.APP_ROLE == "delivery" && item.title == "Pickup Verification") {
            showDeliveryTasks(setOf("PICKUP_ASSIGNED"))
            return
        }
        if (BuildConfig.APP_ROLE == "delivery" && item.title == "Hub Scanning") {
            showDeliveryTasks(setOf("PICKED_UP", "HUB_RECEIVED"))
            return
        }
        if (BuildConfig.APP_ROLE == "delivery" && item.title == "Delivery Verification") {
            showDeliveryTasks(setOf("OUT_FOR_DELIVERY"))
            return
        }
        if (BuildConfig.APP_ROLE == "delivery" && item.title == "Delivery History") {
            showDeliveryTasks(setOf("DELIVERED"))
            return
        }
        if (BuildConfig.APP_ROLE == "delivery" && item.title == "My Earnings") {
            showDeliveryEarningsScreen()
            return
        }
        if (BuildConfig.APP_ROLE == "owner" && item.title == "Payments & Reports") {
            showOwnerPayoutReviewScreen()
            return
        }
        if (BuildConfig.APP_ROLE == "owner" && item.title == "Payment Register") {
            showOwnerPaymentRegisterScreen()
            return
        }
        if (BuildConfig.APP_ROLE == "owner" && item.title == "Issue Delivery OTP") {
            showOwnerOtpScreen()
            return
        }
        if (BuildConfig.APP_ROLE == "owner" && item.title == "Pricing & Commission Settings") {
            showOwnerPricingScreen()
            return
        }
        if (BuildConfig.APP_ROLE == "owner" && item.title == "Owner Dashboard") {
            showOwnerDashboardScreen()
            return
        }
        if (BuildConfig.APP_ROLE == "owner" && item.title == "Packing Weight Review") {
            showOwnerPackingReviewScreen()
            return
        }
        if (BuildConfig.APP_ROLE == "owner" && item.title == "Parcel Management") {
            showOwnerParcelsScreen()
            return
        }
        if (BuildConfig.APP_ROLE == "owner" && item.title == "Hub Management") {
            showOwnerHubManagementScreen()
            return
        }
        if (BuildConfig.APP_ROLE == "owner" && item.title == "Approved Delivery Partners") {
            showOwnerDeliveryPartnersScreen()
            return
        }
        if (BuildConfig.APP_ROLE == "owner" && item.title == "Seller Management") {
            showApprovalScreen(true)
            return
        }
        if (BuildConfig.APP_ROLE == "owner" && item.title == "Delivery Management") {
            showOwnerDeliveryPartnersScreen()
            return
        }
        val scroll = ScrollView(this).apply {
            setBackgroundColor(backgroundColor)
            isFillViewport = true
        }

        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(22), dp(20), dp(30))
        }

        scroll.addView(page)
        addHeader(page, item.title)

        page.addView(
            makeText("इस सुविधा की जानकारी", 18, navy, true).apply {
                setPadding(0, dp(24), 0, dp(12))
            }
        )

        page.addView(
            makeText(item.description, 15, muted, false).apply {
                setPadding(0, 0, 0, dp(14))
            }
        )

        val detailCard = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(16), dp(18), dp(16), dp(18))
            background = rounded(white, 14)
            elevation = dp(2).toFloat()
        }

        detailCard.addView(
            makeText("विवरण", 16, navy, true)
        )

        detailCard.addView(
            makeText(item.details, 15, muted, false).apply {
                setPadding(0, dp(10), 0, 0)
            }
        )

        page.addView(detailCard, itemParams())

        page.addView(
            makeText(
                "नोट: यह मेनू अभी जानकारी दिखाता है; इसकी पूरी काम करने वाली सुविधा इस टेस्ट संस्करण में सक्रिय नहीं है।",
                13,
                muted,
                false
            ).apply {
                setPadding(dp(4), dp(18), dp(4), dp(18))
            }
        )

        val backButton = Button(this).apply {
            text = "मुख्य पेज पर वापस जाएँ"
            setTextColor(white)
            textSize = 15f
            backgroundTintList =
                android.content.res.ColorStateList.valueOf(navy)

            setOnClickListener {
                showHome()
            }
        }

        page.addView(
            backButton,
            LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            )
        )

        setContentView(scroll)
    }



    private fun showSupportScreen() {
        val isOwner = BuildConfig.APP_ROLE == "owner"
        val token = accessToken
        val scroll = ScrollView(this).apply { setBackgroundColor(backgroundColor); isFillViewport = true }
        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(22), dp(20), dp(30))
        }
        scroll.addView(page)
        addHeader(page, if (isOwner) "Support Cases" else "Help & Support")
        addContextualHelp(page, "सहायता और शिकायत", "समस्या बताते समय Tracking ID, समस्या का समय और स्पष्ट विवरण दें। OTP, पासवर्ड, UPI PIN या पूरा Aadhaar नंबर कभी न भेजें। भुगतान विवाद में बैंक/UPI का सुरक्षित संदर्भ दें; संवेदनशील जानकारी छिपाकर रखें।")

        page.addView(
            makeText(
                "NAJAKAT EXPRESS कंपनी सहायता: ${NajakatCompanyContact.PHONE}",
                14, navy, true
            ),
            itemParams()
        )
        val callButton = Button(this).apply {
            text = "कंपनी को फोन करें: ${NajakatCompanyContact.PHONE}"
            isAllCaps = false
            setOnClickListener {
                try {
                    startActivity(android.content.Intent(android.content.Intent.ACTION_DIAL, android.net.Uri.parse("tel:${NajakatCompanyContact.PHONE}")))
                } catch (_: android.content.ActivityNotFoundException) {
                    android.widget.Toast.makeText(this@MainActivity, "फोन करने के लिए कोई डायलर ऐप उपलब्ध नहीं है।", android.widget.Toast.LENGTH_LONG).show()
                }
            }
        }
        page.addView(callButton, itemParams())
        val whatsappButton = Button(this).apply {
            text = "WhatsApp पर संदेश भेजें"
            isAllCaps = false
            setOnClickListener {
                try {
                    startActivity(android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse(NajakatCompanyContact.WHATSAPP_URL)))
                } catch (_: android.content.ActivityNotFoundException) {
                    android.widget.Toast.makeText(this@MainActivity, "WhatsApp खोलने के लिए कोई उपयुक्त ऐप उपलब्ध नहीं है।", android.widget.Toast.LENGTH_LONG).show()
                }
            }
        }
        page.addView(whatsappButton, itemParams())

        val status = makeText("सहायता रिक्वेस्ट लोड हो रही है।", 14, muted, false)
        page.addView(status, itemParams())
        val pageSize = 25
        var pageOffset = 0
        val pageInfo = makeText("", 13, muted, true)
        val statusFilterValues = arrayOf<String?>(null, "OPEN", "IN_REVIEW", "RESOLVED", "CLOSED")
        val statusFilterLabels = arrayOf("सभी स्थिति", "नई रिक्वेस्ट", "जाँच में", "हल हुई", "बंद")
        var selectedStatusFilter: String? = null
        val statusFilterButton = Button(this).apply { text = "स्थिति: सभी स्थिति" }
        val caseContainer = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        val pageControls = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        val previousPage = Button(this).apply {
            text = "पिछला पेज"
            isEnabled = false
        }
        val nextPage = Button(this).apply {
            text = "अगला पेज"
            isEnabled = false
        }
        pageControls.addView(previousPage, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
        pageControls.addView(nextPage, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
        page.addView(pageInfo, itemParams())
        if (isOwner) page.addView(statusFilterButton, itemParams())
        page.addView(caseContainer, itemParams())
        page.addView(pageControls, itemParams())

        fun refreshCases() {
            val currentToken = token
            if (currentToken.isNullOrBlank()) {
                status.text = "लॉगिन दोबारा करें।"
                return
            }
            val statusQuery = selectedStatusFilter?.let { "&status=$it" } ?: ""
            ApiClient.request("support?limit=$pageSize&offset=$pageOffset$statusQuery", accessToken = currentToken) { result ->
                result.fold(
                    onSuccess = { response ->
                        val cases = response.optJSONArray("supportCases")
                        val pagination = response.optJSONObject("pagination")
                        val total = pagination?.optInt("total", 0) ?: 0
                        val hasMore = pagination?.optBoolean("hasMore", false) ?: false
                        caseContainer.removeAllViews()
                        if (cases == null || cases.length() == 0) {
                            caseContainer.addView(makeText("अभी कोई सहायता रिक्वेस्ट नहीं है।", 14, muted, false), itemParams())
                        } else {
                            for (index in 0 until cases.length()) {
                                val item = cases.optJSONObject(index) ?: continue
                                val card = LinearLayout(this).apply {
                                    orientation = LinearLayout.VERTICAL
                                    setPadding(dp(14), dp(14), dp(14), dp(14))
                                    background = rounded(white, 12)
                                    elevation = dp(2).toFloat()
                                }
                                card.addView(makeText(item.optString("caseNumber"), 15, navy, true))
                                card.addView(makeText(item.optString("title"), 15, navy, true).apply { setPadding(0, dp(6), 0, 0) })
                                card.addView(makeText(item.optString("description"), 13, muted, false).apply { setPadding(0, dp(4), 0, 0) })
                                val statusLabel = when (item.optString("status")) {
                                    "OPEN" -> "नई रिक्वेस्ट"
                                    "IN_REVIEW" -> "जाँच में"
                                    "RESOLVED" -> "हल हुई"
                                    "CLOSED" -> "बंद"
                                    else -> "स्थिति उपलब्ध नहीं"
                                }
                                val categoryLabel = when (item.optString("category")) {
                                    "PARCEL_DELAY" -> "पार्सल में देरी"
                                    "PICKUP" -> "Pickup समस्या"
                                    "DELIVERY" -> "Delivery समस्या"
                                    "PAYMENT" -> "भुगतान समस्या"
                                    "APP_TECHNICAL" -> "ऐप समस्या"
                                    else -> "अन्य सहायता"
                                }
                                card.addView(makeText("विषय: $categoryLabel", 13, muted, false).apply { setPadding(0, dp(6), 0, 0) })
                                card.addView(makeText("स्थिति: $statusLabel | Tracking: " + item.optString("trackingId", "नहीं दिया गया"), 13, muted, true).apply { setPadding(0, dp(8), 0, 0) })
                                val customerMessage = item.optString("customerMessage")
                                if (customerMessage.isNotBlank() && customerMessage != "null") {
                                    card.addView(makeText("कंपनी का जवाब: $customerMessage", 13, navy, true).apply { setPadding(0, dp(6), 0, 0) })
                                }
                                if (isOwner) {
                                    val note = item.optString("ownerNote")
                                    if (note.isNotBlank() && note != "null") {
                                        card.addView(makeText("Owner नोट: $note", 13, muted, false).apply { setPadding(0, dp(5), 0, 0) })
                                    }
                                    val actions = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
                                    val review = Button(this).apply {
                                        text = "जाँच में लें"
                                        isEnabled = item.optString("status") == "OPEN"
                                        setOnClickListener { updateSupportCase(item.optInt("id"), "IN_REVIEW", "Owner द्वारा जाँच शुरू") { refreshCases() } }
                                    }
                                    val resolve = Button(this).apply {
                                        text = "हल हो गया"
                                        isEnabled = item.optString("status") != "RESOLVED" && item.optString("status") != "CLOSED"
                                        setOnClickListener {
                                            val messageInput = EditText(this@MainActivity).apply {
                                                hint = "ग्राहक को भेजा जाने वाला समाधान लिखें"
                                                minLines = 2
                                                maxLines = 5
                                                inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE
                                            }
                                            AlertDialog.Builder(this@MainActivity)
                                                .setTitle("ग्राहक के लिए जवाब")
                                                .setMessage("यह संदेश ग्राहक को उसकी सहायता रिक्वेस्ट में दिखाई देगा। निजी Owner नोट इसमें न लिखें।")
                                                .setView(messageInput)
                                                .setNegativeButton("रद्द करें", null)
                                                .setPositiveButton("समाधान भेजें") { _, _ ->
                                                    val customerMessage = messageInput.text.toString().trim()
                                                    if (customerMessage.length < 4) {
                                                        Toast.makeText(this@MainActivity, "ग्राहक के लिए कम से कम 4 अक्षरों का जवाब लिखें।", Toast.LENGTH_LONG).show()
                                                    } else {
                                                        updateSupportCase(item.optInt("id"), "RESOLVED", "Owner द्वारा समाधान दर्ज", customerMessage) { refreshCases() }
                                                    }
                                                }
                                                .show()
                                        }
                                    }
                                    val close = Button(this).apply {
                                        text = "बंद करें"
                                        isEnabled = item.optString("status") == "RESOLVED"
                                        setOnClickListener {
                                            AlertDialog.Builder(this@MainActivity)
                                                .setTitle("सहायता रिक्वेस्ट बंद करें?")
                                                .setMessage("यह केवल हल हुई रिक्वेस्ट को बंद करेगा। बंद होने के बाद इसे दोबारा नहीं खोला जा सकेगा।")
                                                .setNegativeButton("वापस", null)
                                                .setPositiveButton("हाँ, बंद करें") { _, _ ->
                                                    updateSupportCase(item.optInt("id"), "CLOSED", "हल हुई सहायता रिक्वेस्ट Owner द्वारा बंद की गई") { refreshCases() }
                                                }
                                                .show()
                                        }
                                    }
                                    actions.addView(review, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
                                    actions.addView(resolve, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
                                    actions.addView(close, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
                                    card.addView(actions, itemParams())
                                }
                                caseContainer.addView(card, itemParams())
                            }
                        }
                        val shownFrom = if (total == 0) 0 else pageOffset + 1
                        val shownTo = pageOffset + (cases?.length() ?: 0)
                        pageInfo.text = "कुल $total में से $shownFrom–$shownTo"
                        previousPage.isEnabled = pageOffset > 0
                        nextPage.isEnabled = hasMore
                        status.text = if (isOwner) "सभी सहायता रिक्वेस्ट" else "आपकी सहायता रिक्वेस्ट"
                    },
                    onFailure = { error -> status.text = error.message ?: "रिक्वेस्ट लोड नहीं हुई।" }
                )
            }
        }

        statusFilterButton.setOnClickListener {
            val selectedIndex = statusFilterValues.indexOf(selectedStatusFilter)
            AlertDialog.Builder(this)
                .setTitle("सहायता रिक्वेस्ट की स्थिति")
                .setSingleChoiceItems(statusFilterLabels, selectedIndex) { dialog, which ->
                    selectedStatusFilter = statusFilterValues[which]
                    statusFilterButton.text = "स्थिति: ${statusFilterLabels[which]}"
                    pageOffset = 0
                    dialog.dismiss()
                    refreshCases()
                }
                .setNegativeButton("रद्द करें", null)
                .show()
        }

        previousPage.setOnClickListener {
            pageOffset = (pageOffset - pageSize).coerceAtLeast(0)
            refreshCases()
        }
        nextPage.setOnClickListener {
            pageOffset += pageSize
            refreshCases()
        }

        if (!isOwner) {
            val categories = listOf(
                "पार्सल में देरी" to "PARCEL_DELAY",
                "Pickup समस्या" to "PICKUP",
                "Delivery समस्या" to "DELIVERY",
                "भुगतान समस्या" to "PAYMENT",
                "ऐप समस्या" to "APP_TECHNICAL",
                "अन्य" to "OTHER"
            )
            val category = Spinner(this).apply {
                adapter = ArrayAdapter(this@MainActivity, android.R.layout.simple_spinner_dropdown_item, categories.map { it.first })
            }
            val title = EditText(this).apply { hint = "समस्या का छोटा शीर्षक"; isSingleLine = true }
            val tracking = EditText(this).apply { hint = "NRK Tracking ID (वैकल्पिक)"; isSingleLine = true }
            val description = EditText(this).apply {
                hint = "समस्या पूरी तरह लिखें"
                minLines = 3
                gravity = Gravity.TOP
                inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE
            }
            page.addView(makeText("नई सहायता रिक्वेस्ट", 17, navy, true), itemParams())
            page.addView(category, itemParams())
            page.addView(title, itemParams())
            page.addView(tracking, itemParams())
            page.addView(description, itemParams())
            val submit = Button(this).apply {
                text = "सहायता रिक्वेस्ट भेजें"
                setOnClickListener {
                    val selectedTracking = tracking.text.toString().trim()
                    val body = JSONObject()
                        .put("category", categories[category.selectedItemPosition].second)
                        .put("title", title.text.toString().trim())
                        .put("description", description.text.toString().trim())
                    if (selectedTracking.isNotBlank()) body.put("trackingId", selectedTracking)
                    isEnabled = false
                    ApiClient.request("support", "POST", token, body) { result ->
                        isEnabled = true
                        result.fold(
                            onSuccess = {
                                status.text = "आपकी सहायता रिक्वेस्ट जमा हो गई।"
                                title.text.clear()
                                tracking.text.clear()
                                description.text.clear()
                                refreshCases()
                            },
                            onFailure = { error -> status.text = error.message ?: "रिक्वेस्ट जमा नहीं हुई।" }
                        )
                    }
                }
            }
            page.addView(submit, itemParams())
        }

        val refresh = Button(this).apply { text = "रिक्वेस्ट Refresh करें"; setOnClickListener { pageOffset = 0; refreshCases() } }
        page.addView(refresh, itemParams())
        val back = Button(this).apply { text = "मुख्य पेज पर वापस जाएँ"; setOnClickListener { showHome() } }
        page.addView(back, itemParams())
        setContentView(scroll)
        refreshCases()
    }

    private fun updateSupportCase(caseId: Int, newStatus: String, note: String, customerMessage: String? = null, onComplete: () -> Unit) {
        val token = accessToken ?: return
        val body = JSONObject().put("status", newStatus).put("ownerNote", note)
        if (!customerMessage.isNullOrBlank()) body.put("customerMessage", customerMessage)
        ApiClient.request("support/$caseId", "PATCH", token, body) { result ->
            result.fold(
                onSuccess = { onComplete() },
                onFailure = { error ->
                    AlertDialog.Builder(this)
                        .setMessage(error.message ?: "सहायता रिक्वेस्ट अपडेट नहीं हुई।")
                        .setPositiveButton("ठीक है", null)
                        .show()
                }
            )
        }
    }

    private fun showSellerPickupAddressScreen() {
        val scroll = ScrollView(this).apply { setBackgroundColor(backgroundColor); isFillViewport = true }
        val page = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(20), dp(22), dp(20), dp(30)) }
        scroll.addView(page)
        addHeader(page, "Seller Pickup Address")
        page.addView(makeText(
            "अपना दुकान या घर का सही Pickup पता भरें। नीचे केवल Owner द्वारा सत्यापित सक्रिय इलाके चुनने के लिए मिलेंगे। नया या बदला हुआ पता Owner की मंजूरी मिलने तक Parcel Checkout के लिए मान्य नहीं होगा।",
            14, muted, false
        ).apply { setPadding(0, dp(12), 0, dp(14)) })

        page.addView(makeText("सत्यापित सेवा क्षेत्र", 15, navy, true))
        val options = mutableListOf<PickupLocalityOption>()
        val locality = Spinner(this).apply {
            adapter = ArrayAdapter(this@MainActivity, android.R.layout.simple_spinner_dropdown_item, options)
        }
        page.addView(locality, itemParams())

        page.addView(makeText("पूरा Pickup पता", 15, navy, true).apply { setPadding(0, dp(12), 0, dp(4)) })
        val address = EditText(this).apply {
            hint = "दुकान/मकान नंबर, सड़क, मोहल्ला और पहचान"
            minLines = 3
            gravity = Gravity.TOP
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE
            setPadding(dp(12), dp(12), dp(12), dp(12))
            background = rounded(white, 10)
        }
        page.addView(address, itemParams())

        page.addView(makeText("पास की पहचान (वैकल्पिक)", 15, navy, true).apply { setPadding(0, dp(10), 0, dp(4)) })
        val landmark = EditText(this).apply {
            hint = "जैसे: मुख्य बाजार के पास"
            setPadding(dp(12), dp(10), dp(12), dp(10))
            background = rounded(white, 10)
        }
        page.addView(landmark, itemParams())
        val status = makeText("सत्यापित इलाके लोड हो रहे हैं...", 14, muted, false).apply { setPadding(0, dp(12), 0, dp(12)) }
        page.addView(status)

        val submit = Button(this).apply {
            text = "पता Owner की मंजूरी के लिए भेजें"
            isAllCaps = false
            setTextColor(white)
            backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
            setOnClickListener {
                val token = accessToken
                val selected = locality.selectedItem as? PickupLocalityOption
                val addressText = address.text.toString().trim()
                if (token.isNullOrBlank()) { status.text = "लॉगिन समाप्त है। दोबारा लॉगिन करें।"; return@setOnClickListener }
                if (selected == null) { status.text = "पहले सूची से सत्यापित इलाका चुनें।"; return@setOnClickListener }
                if (addressText.length < 8) { status.text = "पूरा Pickup पता कम से कम 8 अक्षरों में लिखें।"; return@setOnClickListener }
                isEnabled = false
                status.text = "पता Owner को भेजा जा रहा है..."
                val body = JSONObject()
                    .put("serviceableLocalityId", selected.id)
                    .put("addressLine", addressText)
                    .put("landmark", landmark.text.toString().trim())
                ApiClient.request("seller/pickup-location", method = "POST", accessToken = token, body = body) { result ->
                    isEnabled = true
                    result.fold(
                        onSuccess = { response ->
                            status.text = response.optString("message", "पता Owner की जाँच के लिए भेजा गया।")
                            address.text.clear()
                            landmark.text.clear()
                        },
                        onFailure = { error -> status.text = error.message ?: "पता जमा नहीं हो सका।" }
                    )
                }
            }
        }
        page.addView(submit, itemParams())
        val refresh = Button(this).apply {
            text = "सत्यापित इलाकों की सूची Refresh करें"
            isAllCaps = false
            setOnClickListener { loadPickupLocalities(options, locality, status, submit) }
        }
        page.addView(refresh, itemParams())
        page.addView(Button(this).apply { text = "मुख्य पेज पर वापस जाएँ"; setOnClickListener { showHome() } }, itemParams())
        setContentView(scroll)

        if (accessToken.isNullOrBlank() || !ApiClient.isConfigured()) {
            status.text = "Seller लॉगिन और HTTPS Backend जरूरी है।"
            submit.isEnabled = false
        } else {
            loadPickupLocalities(options, locality, status, submit)
        }
    }

    private data class PickupLocalityOption(val id: Int, val label: String) {
        override fun toString(): String = label
    }

    private fun loadPickupLocalities(
        options: MutableList<PickupLocalityOption>,
        spinner: Spinner,
        status: TextView,
        submit: Button
    ) {
        val token = accessToken
        if (token.isNullOrBlank()) {
            status.text = "Seller लॉगिन जरूरी है।"
            submit.isEnabled = false
            return
        }

        options.clear()
        (spinner.adapter as? ArrayAdapter<PickupLocalityOption>)?.notifyDataSetChanged()
        submit.isEnabled = false

        // Load every active locality page. The API caps each response at 100;
        // reading only offset=0 silently hid all later localities in larger blocks.
        fun loadPage(offset: Int) {
            status.text = if (offset == 0) {
                "सत्यापित इलाके लोड हो रहे हैं..."
            } else {
                "${options.size} इलाके मिले; बाकी सूची लोड हो रही है..."
            }
            ApiClient.request(
                "seller/pickup-localities?limit=100&offset=$offset",
                accessToken = token
            ) { result ->
                result.fold(
                    onSuccess = { response ->
                        val rows = response.optJSONArray("localities")
                        val count = rows?.length() ?: 0
                        if (rows != null) {
                            for (i in 0 until rows.length()) {
                                val row = rows.optJSONObject(i) ?: continue
                                val id = row.optInt("id")
                                if (id <= 0) continue
                                val label = "${row.optString("locality_name")} • ${row.optString("block_name")} • ${row.optString("post_office_name")} • ${row.optString("pincode")}"
                                if (options.none { it.id == id }) {
                                    options.add(PickupLocalityOption(id, label))
                                }
                            }
                        }

                        val pagination = response.optJSONObject("pagination")
                        val hasMore = pagination?.optBoolean("hasMore", false) == true
                        if (hasMore && count > 0 && offset < 100000) {
                            loadPage(offset + count)
                        } else {
                            (spinner.adapter as? ArrayAdapter<PickupLocalityOption>)?.notifyDataSetChanged()
                            submit.isEnabled = options.isNotEmpty()
                            status.text = if (options.isEmpty()) {
                                "अभी कोई सत्यापित सक्रिय इलाका उपलब्ध नहीं है। Owner से इलाके की जाँच पूरी करवाएँ।"
                            } else {
                                "कुल ${options.size} सत्यापित इलाके उपलब्ध हैं। पता जमा करने के बाद Owner की मंजूरी जरूरी होगी।"
                            }
                        }
                    },
                    onFailure = { error ->
                        // Do not allow submission from a partial list after a page fails.
                        submit.isEnabled = false
                        status.text = error.message ?: "सत्यापित इलाकों की पूरी सूची लोड नहीं हुई। दोबारा खोलकर प्रयास करें।"
                    }
                )
            }
        }

        loadPage(0)
    }

    private fun showSellerTutorScreen() {
        val scroll = ScrollView(this).apply {
            setBackgroundColor(backgroundColor)
            isFillViewport = true
        }
        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(22), dp(20), dp(30))
        }
        scroll.addView(page)
        addHeader(page, "Seller Tutor")
        page.addView(makeText("NAJAKAT EXPRESS Seller Training", 19, navy, true))
        page.addView(makeText("हर पाठ पढ़ें या हिंदी / اردو में आवाज़ सुनें। यह प्रशिक्षण फोन में ऑफलाइन उपलब्ध है; आवाज़ आपके फोन के Text-to-Speech इंजन से चलेगी।", 14, muted, false).apply { setPadding(0, dp(10), 0, dp(12)) })

        if (tutorTts == null) {
            tutorTts = TextToSpeech(this) { status ->
                tutorTtsReady = status == TextToSpeech.SUCCESS
                if (!tutorTtsReady) {
                    Toast.makeText(this, "फोन में आवाज़ सुविधा उपलब्ध नहीं है। पाठ पढ़कर सीख सकते हैं।", Toast.LENGTH_LONG).show()
                }
            }
        }

        val lessons = listOf(
            Triple(
                "1. Registration and approval",
                "सही नाम, मोबाइल और pickup address भरें। दुकान या घर से काम करने वाला Seller आवेदन कर सकता है। Owner की मंजूरी मिलने तक account सक्रिय नहीं होगा।",
                "درست نام، موبائل نمبر اور پک اَپ کا پتہ درج کریں۔ دکان یا گھر سے کام کرنے والا سیلر درخواست دے سکتا ہے۔ مالک کی منظوری تک اکاؤنٹ فعال نہیں ہوگا۔"
            ),
            Triple(
                "2. Allowed parcel items",
                "केवल सुरक्षित non-perishable सामान बुक करें: पैक्ड खाद्य सामग्री, अनाज, दाल, मसाले, स्टेशनरी, personal care और hardware। दूध, दही, पनीर, ताजा फल-सब्जी, मांस, मछली, अंडा, ice cream और पका हुआ खाना स्वीकार न करें।",
                "صرف محفوظ اور جلد خراب نہ ہونے والا سامان بک کریں، جیسے پیک شدہ خوراک، اناج، دال، مصالحے، اسٹیشنری، ذاتی استعمال کی اشیا اور ہارڈویئر۔ دودھ، دہی، پنیر، تازہ پھل اور سبزیاں، گوشت، مچھلی، انڈے، آئس کریم یا پکا ہوا کھانا قبول نہ کریں۔"
            ),
            Triple(
                "3. Product details and packing",
                "सामान का सही नाम, मात्रा, वजन, रंग और स्थिति लिखें। सामान को मजबूत पैकिंग में रखें, रिसाव या टूट-फूट से बचाएँ और पैकेट पर सही pickup तथा delivery जानकारी दें।",
                "سامان کا درست نام، مقدار، وزن، رنگ اور حالت لکھیں۔ سامان کو مضبوط پیکنگ میں رکھیں، رسنے یا ٹوٹنے سے بچائیں، اور پیکٹ پر درست پک اَپ اور ڈیلیوری کی معلومات درج کریں۔"
            ),
            Triple(
                "4. Booking and pickup",
                "Booking से पहले ग्राहक का नाम, मोबाइल, पूरा पता और PIN जाँचें। पार्सल तैयार रखें और केवल अधिकृत Delivery Partner को सौंपें। Pickup की पुष्टि ऐप में दर्ज करें।",
                "بکنگ سے پہلے گاہک کا نام، موبائل نمبر، مکمل پتہ اور پن کوڈ چیک کریں۔ پارسل تیار رکھیں اور صرف منظور شدہ ڈیلیوری پارٹنر کے حوالے کریں۔ پک اَپ کی تصدیق ایپ میں درج کریں۔"
            ),
            Triple(
                "5. NRK tracking and OTP",
                "हर बुकिंग का NRK Tracking ID सुरक्षित रखें। ग्राहक को tracking जानकारी दें। Delivery OTP किसी को पहले से न बताएँ; सही डिलीवरी की पुष्टि के समय ही ग्राहक से OTP दर्ज करवाएँ।",
                "ہر بکنگ کا NRK ٹریکنگ آئی ڈی محفوظ رکھیں اور گاہک کو ٹریکنگ کی معلومات دیں۔ ڈیلیوری OTP پہلے سے کسی کو نہ بتائیں؛ صرف درست ڈیلیوری کی تصدیق کے وقت گاہک سے OTP درج کروائیں۔"
            ),
            Triple(
                "6. Cash, UPI and settlement",
                "ग्राहक से केवल ऐप में दिखाए गए CASH या UPI तरीके से भुगतान लें। भुगतान का प्रमाण रखें। कंपनी कमीशन और Seller payout का हिसाब ऐप में मिलाएँ; बिना पुष्टि के भुगतान को received न मानें।",
                "گاہک سے صرف ایپ میں دکھائے گئے CASH یا UPI طریقے سے ادائیگی لیں۔ ادائیگی کا ثبوت محفوظ رکھیں۔ کمپنی کمیشن اور سیلر کی ادائیگی کا حساب ایپ میں ملائیں؛ تصدیق کے بغیر ادائیگی کو وصول شدہ نہ سمجھیں۔"
            )
        )

        fun speakLesson(text: String, language: String) {
            val engine = tutorTts
            if (engine == null || !tutorTtsReady) {
                Toast.makeText(this, "आवाज़ तैयार हो रही है। कुछ देर बाद फिर दबाएँ।", Toast.LENGTH_SHORT).show()
                return
            }
            val locale = if (language == "ur") Locale("ur", "PK") else Locale("hi", "IN")
            val languageStatus = engine.setLanguage(locale)
            if (languageStatus == TextToSpeech.LANG_MISSING_DATA ||
                languageStatus == TextToSpeech.LANG_NOT_SUPPORTED) {
                Toast.makeText(this, if (language == "ur") "फोन में Urdu आवाज़ डेटा उपलब्ध नहीं है।" else "फोन में Hindi आवाज़ डेटा उपलब्ध नहीं है।", Toast.LENGTH_LONG).show()
                return
            }
            engine.speak(text, TextToSpeech.QUEUE_FLUSH, null, "seller-tutor-$language")
        }

        lessons.forEach { (title, hindi, urdu) ->
            val button = Button(this).apply {
                text = title
                textSize = 14f
                setTextColor(white)
                backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
                setOnClickListener {
                    val lesson = LinearLayout(this@MainActivity).apply {
                        orientation = LinearLayout.VERTICAL
                        setPadding(dp(18), dp(8), dp(18), dp(4))
                    }
                    lesson.addView(makeText(hindi, 14, navy, false).apply { setPadding(0, 0, 0, dp(12)) })
                    lesson.addView(makeText(urdu, 14, navy, false).apply { setPadding(0, 0, 0, dp(12)) })
                    val hindiButton = Button(this@MainActivity).apply {
                        text = "हिंदी में सुनें"
                        setOnClickListener { speakLesson(hindi, "hi") }
                    }
                    val urduButton = Button(this@MainActivity).apply {
                        text = "اردو میں سنیں"
                        setOnClickListener { speakLesson(urdu, "ur") }
                    }
                    val stopButton = Button(this@MainActivity).apply {
                        text = "आवाज़ रोकें"
                        setOnClickListener { tutorTts?.stop() }
                    }
                    lesson.addView(hindiButton, itemParams())
                    lesson.addView(urduButton, itemParams())
                    lesson.addView(stopButton, itemParams())
                    AlertDialog.Builder(this@MainActivity)
                        .setTitle(title)
                        .setView(ScrollView(this@MainActivity).apply { addView(lesson) })
                        .setPositiveButton("बंद करें", null)
                        .show()
                }
            }
            page.addView(button, itemParams())
        }
        val back = Button(this).apply {
            text = "मुख्य पेज पर वापस जाएँ"
            setOnClickListener { tutorTts?.stop(); showHome() }
        }
        page.addView(back, itemParams())
        setContentView(scroll)
    }

    private fun showSellerPackingScreen() {
        val scroll = ScrollView(this).apply { setBackgroundColor(backgroundColor); isFillViewport = true }
        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(22), dp(20), dp(30))
        }
        scroll.addView(page)
        addHeader(page, "Packing & Weight")
        addContextualHelp(page, "Seller पैकिंग और वजन", "हर पार्सल की Tracking ID मिलाएँ। सामान और मात्रा जाँचें, सुरक्षित पैकिंग करें, वास्तविक वजन और माप सही दर्ज करें। सभी जरूरी checklist पूरे होने पर ही रिकॉर्ड सेव करें। प्रतिबंधित या जल्दी खराब होने वाला सामान स्वीकार न करें।")
        page.addView(makeText("अपने Seller खाते के पार्सल में से चुनें। पैकिंग रिकॉर्ड सर्वर पर सेव होगा।", 15, muted, false))
        val status = makeText("आपकी बुकिंग लोड हो रही हैं...", 14, muted, false).apply {
            setPadding(0, dp(14), 0, dp(12))
        }
        page.addView(status)
        val back = Button(this).apply {
            text = "मुख्य पेज पर वापस जाएँ"
            setOnClickListener { showHome() }
        }
        page.addView(back, itemParams())
        setContentView(scroll)

        val token = accessToken
        if (token.isNullOrBlank()) {
            status.text = "पहले Seller खाते में लॉगिन करें।"
            return
        }

        fun openPackingDialog(trackingId: String, bookedWeight: Double) {
            val form = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(dp(18), dp(8), dp(18), dp(4))
            }
            form.addView(makeText("Tracking ID: $trackingId", 14, navy, true))
            form.addView(makeText("बुकिंग वजन: %.2f kg".format(bookedWeight), 13, muted, false))
            val labels = listOf(
                "सही सामान और मात्रा की जाँच करें।",
                "नाजुक सामान को cushioning दें।",
                "मजबूत डिब्बा या सुरक्षित पैकिंग इस्तेमाल करें।",
                "पैकेट अच्छी तरह बंद करें; रिसाव न हो।",
                "ग्राहक और pickup जानकारी सही रखें।",
                "प्रतिबंधित या जल्दी खराब होने वाला सामान न भेजें।"
            )
            val keys = listOf(
                "itemAndQuantityChecked",
                "fragileItemCushioned",
                "securePackagingUsed",
                "packageSealedAndNoLeak",
                "customerAndPickupDetailsChecked",
                "restrictedAndPerishableItemsExcluded"
            )
            form.addView(makeText("Packing checklist", 14, navy, true).apply { setPadding(0, dp(10), 0, dp(4)) })
            val checklist = labels.map { label ->
                android.widget.CheckBox(this).apply {
                    text = label
                    textSize = 13f
                    setTextColor(navy)
                    form.addView(this)
                }
            }
            fun numberField(hint: String): EditText = EditText(this).apply {
                this.hint = hint
                inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL
                setSingleLine(true)
            }
            val weight = numberField("वास्तविक वजन (kg)")
            val length = numberField("लंबाई (cm)")
            val width = numberField("चौड़ाई (cm)")
            val height = numberField("ऊँचाई (cm)")
            listOf(weight, length, width, height).forEach { field ->
                field.setPadding(dp(10), dp(8), dp(10), dp(8))
                form.addView(field, itemParams())
            }
            val dialog = AlertDialog.Builder(this)
                .setTitle("पैकिंग रिकॉर्ड")
                .setView(ScrollView(this).apply { addView(form) })
                .setNegativeButton("रद्द करें", null)
                .setPositiveButton("सर्वर पर सेव करें", null)
                .create()
            dialog.setOnShowListener {
                dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                    val actualWeight = weight.text.toString().trim().toDoubleOrNull()
                    val dimensions = listOf(
                        length.text.toString().trim().toDoubleOrNull(),
                        width.text.toString().trim().toDoubleOrNull(),
                        height.text.toString().trim().toDoubleOrNull()
                    )
                    if (checklist.any { !it.isChecked }) {
                        status.text = "सेव करने से पहले सभी छह Packing Checklist बिंदु टिक करें।"
                        return@setOnClickListener
                    }
                    if (actualWeight == null || actualWeight <= 0.0 || actualWeight > 1000.0 ||
                        dimensions.any { it == null || it <= 0.0 || it > 2000.0 }) {
                        status.text = "वजन 0 से अधिक और 1000 kg तक; सभी माप 0 से अधिक और 2000 cm तक भरें।"
                        return@setOnClickListener
                    }
                    val checklistJson = JSONObject()
                    keys.forEachIndexed { index, key -> checklistJson.put(key, checklist[index].isChecked) }
                    val body = JSONObject()
                        .put("actualWeightKg", actualWeight)
                        .put("lengthCm", dimensions[0]!!)
                        .put("widthCm", dimensions[1]!!)
                        .put("heightCm", dimensions[2]!!)
                        .put("checklist", checklistJson)
                    dialog.getButton(AlertDialog.BUTTON_POSITIVE).isEnabled = false
                    status.text = "पैकिंग रिकॉर्ड सर्वर पर सेव हो रहा है..."
                    ApiClient.request(
                        "seller/parcels/$trackingId/packing",
                        method = "PUT",
                        accessToken = token,
                        body = body
                    ) { result ->
                        result.fold(
                            onSuccess = { response ->
                                status.text = response.optString("message", "पैकिंग रिकॉर्ड सेव हो गया।")
                                dialog.dismiss()
                                if (response.optBoolean("requiresOwnerReview")) {
                                    AlertDialog.Builder(this@MainActivity)
                                        .setTitle("Owner की जाँच जरूरी")
                                        .setMessage("बुकिंग और वास्तविक वजन में अंतर है। रिकॉर्ड सेव है, लेकिन कीमत या बुकिंग वजन नहीं बदला गया। Owner की जाँच जरूरी है।")
                                        .setPositiveButton("ठीक है", null)
                                        .show()
                                }
                            },
                            onFailure = { error ->
                                status.text = error.message ?: "पैकिंग रिकॉर्ड सेव नहीं हो सका।"
                                dialog.getButton(AlertDialog.BUTTON_POSITIVE).isEnabled = true
                            }
                        )
                    }
                }
            }
            dialog.show()
        }

        ApiClient.request("parcels?limit=100&page=1", accessToken = token) { result ->
            result.fold(
                onSuccess = { response ->
                    val parcels = response.optJSONArray("parcels")
                    if (parcels == null || parcels.length() == 0) {
                        status.text = "अभी आपके Seller खाते से कोई पार्सल बुक नहीं हुआ है।"
                    } else {
                        status.text = "अपना पार्सल चुनें। कुल बुकिंग: ${parcels.length()}"
                        for (index in 0 until parcels.length()) {
                            val parcel = parcels.optJSONObject(index) ?: continue
                            val trackingId = parcel.optString("tracking_id")
                            val bookedWeight = parcel.optDouble("weight_kg", 0.0)
                            val state = parcel.optString("status")
                            val card = LinearLayout(this).apply {
                                orientation = LinearLayout.VERTICAL
                                setPadding(dp(14), dp(12), dp(14), dp(12))
                                background = rounded(white, 12)
                            }
                            card.addView(makeText(trackingId, 15, navy, true))
                            card.addView(makeText("स्थिति: $state\nबुकिंग वजन: %.2f kg".format(bookedWeight), 13, muted, false))
                            val choose = Button(this).apply {
                                text = "इस पार्सल की पैकिंग दर्ज करें"
                                setOnClickListener { openPackingDialog(trackingId, bookedWeight) }
                            }
                            card.addView(choose, itemParams())
                            page.addView(card, itemParams())
                        }
                    }
                },
                onFailure = { error -> status.text = error.message ?: "बुकिंग लोड नहीं हो सकीं।" }
            )
        }
    }

    private fun showLoginScreen() {
        showAuthScreen(false)
    }

    private fun showAuthScreen(register: Boolean) {
        val role = BuildConfig.APP_ROLE.lowercase()
        val roleTitle = when (role) {
            "owner" -> "OWNER LOGIN"
            "seller" -> "SELLER LOGIN"
            "delivery" -> "DELIVERY LOGIN"
            else -> "CUSTOMER LOGIN"
        }
        val scroll = ScrollView(this).apply {
            setBackgroundColor(backgroundColor)
            isFillViewport = true
        }
        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(22), dp(20), dp(30))
        }
        scroll.addView(page)
        addHeader(page, if (register) "नया रजिस्ट्रेशन" else roleTitle)
        if (!register && (role == "seller" || role == "delivery")) {
            page.addView(makeText(
                "नया आवेदन जमा करें। आपका अकाउंट Owner की जाँच और मंजूरी के बाद सक्रिय होगा।",
                14, muted, false
            ).apply { setPadding(0, dp(14), 0, dp(12)) })
        }

        page.addView(
            makeText(
                if (register) "अपनी सही जानकारी भरें।" else "मोबाइल नंबर और पासवर्ड से सुरक्षित लॉगिन करें।",
                15, muted, false
            ).apply { setPadding(0, dp(18), 0, dp(12)) }
        )

        if (register) {
            page.addView(
                makeText(
                    "महत्वपूर्ण: अभी मोबाइल पर OTP नहीं भेजा जाता। इसलिए रजिस्ट्रेशन मोबाइल नंबर के मालिकाना हक़ की पुष्टि नहीं करता। सही नंबर भरें; OTP सत्यापन सेवा उपलब्ध होने पर अलग से जोड़ी जाएगी।",
                    13, muted, false
                ).apply {
                    setPadding(dp(12), dp(12), dp(12), dp(12))
                    background = rounded(white, 10)
                },
                itemParams()
            )
        }

        val fields = linkedMapOf<String, EditText>()
        var registrationServiceArea: Spinner? = null
        var registrationVehicleType: Spinner? = null
        fun addField(key: String, hint: String, password: Boolean = false) {
            val input = EditText(this).apply {
                this.hint = hint
                isSingleLine = false
                inputType = if (password) {
                    InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
                } else {
                    InputType.TYPE_CLASS_TEXT
                }
                if (key == "phone") {
                    // Indian mobile registration accepts exactly ten numeric digits.
                    inputType = InputType.TYPE_CLASS_NUMBER
                    keyListener = android.text.method.DigitsKeyListener.getInstance("0123456789")
                    filters = arrayOf(InputFilter.LengthFilter(10))
                }
                if (key == "password") {
                    filters = arrayOf(InputFilter.LengthFilter(72))
                }
                setPadding(dp(12), dp(12), dp(12), dp(12))
                background = rounded(white, 10)
            }
            fields[key] = input
            page.addView(input, itemParams())
        }

        if (register) {
            addField("fullName", "पूरा नाम")
        }
        addField("phone", "10 अंकों का मोबाइल नंबर")
        addField("password", "पासवर्ड (कम से कम 8 अक्षर)", true)

        if (register && role == "seller") {
            addField("businessName", "दुकान / घर के व्यवसाय का नाम")
            addField("pickupAddress", "पूरा Pickup पता")
            page.addView(makeText("सेवा क्षेत्र चुनें", 14, navy, true))
            registrationServiceArea = Spinner(this).apply {
                adapter = ArrayAdapter(this@MainActivity, android.R.layout.simple_spinner_dropdown_item,
                    purniaServiceAreas)
                setPadding(dp(8), dp(8), dp(8), dp(8))
                background = rounded(white, 10)
            }
            page.addView(registrationServiceArea, itemParams())
        } else if (register && role == "delivery") {
            page.addView(makeText("वाहन प्रकार चुनें", 14, navy, true))
            registrationVehicleType = Spinner(this).apply {
                adapter = ArrayAdapter(this@MainActivity, android.R.layout.simple_spinner_dropdown_item,
                    listOf("TWO_WHEELER", "THREE_WHEELER", "FOUR_WHEELER"))
                setPadding(dp(8), dp(8), dp(8), dp(8))
                background = rounded(white, 10)
            }
            page.addView(registrationVehicleType, itemParams())
            addField("vehicleNumber", "वाहन नंबर (वैकल्पिक)")
            page.addView(makeText("सेवा क्षेत्र चुनें", 14, navy, true))
            registrationServiceArea = Spinner(this).apply {
                adapter = ArrayAdapter(this@MainActivity, android.R.layout.simple_spinner_dropdown_item,
                    purniaServiceAreas)
                setPadding(dp(8), dp(8), dp(8), dp(8))
                background = rounded(white, 10)
            }
            page.addView(registrationServiceArea, itemParams())
        }

        val status = makeText("", 14, muted, false).apply {
            setPadding(dp(8), dp(12), dp(8), dp(12))
        }

        val submit = Button(this).apply {
            text = if (register) "रजिस्ट्रेशन जमा करें" else "लॉगिन करें"
            setTextColor(white)
            backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
        }
        submit.setOnClickListener {
            val phone = fields["phone"]?.text?.toString()?.trim().orEmpty()
            val password = fields["password"]?.text?.toString().orEmpty()
            if (!phone.matches(Regex("^[6-9]\\d{9}$")) || password.length < 8) {
                status.text = "सही 10 अंकों का मोबाइल नंबर और कम से कम 8 अक्षर का पासवर्ड दर्ज करें।"
                return@setOnClickListener
            }
            if (register) {
                val fullName = fields["fullName"]?.text?.toString()?.trim().orEmpty()
                if (fullName.length < 2) {
                    status.text = "कृपया अपना पूरा नाम सही भरें।"
                    return@setOnClickListener
                }
                if (role == "seller") {
                    val businessName = fields["businessName"]?.text?.toString()?.trim().orEmpty()
                    val pickupAddress = fields["pickupAddress"]?.text?.toString()?.trim().orEmpty()
                    if (businessName.length < 2 || pickupAddress.length < 8) {
                        status.text = "दुकान/घर के व्यवसाय का नाम और कम से कम 8 अक्षर का पूरा Pickup पता भरें।"
                        return@setOnClickListener
                    }
                }
            }

            val payload = JSONObject().put("phone", phone).put("password", password)
            if (register) {
                payload.put("fullName", fields["fullName"]?.text?.toString()?.trim().orEmpty())
                if (role == "seller") {
                    payload.put("businessName", fields["businessName"]?.text?.toString()?.trim().orEmpty())
                    payload.put("pickupAddress", fields["pickupAddress"]?.text?.toString()?.trim().orEmpty())
                    payload.put("serviceArea", (registrationServiceArea?.selectedItem as? ServiceAreaOption)?.value.orEmpty())
                } else if (role == "delivery") {
                    payload.put("vehicleType", registrationVehicleType?.selectedItem?.toString().orEmpty())
                    val vehicleNumber = fields["vehicleNumber"]?.text?.toString()?.trim().orEmpty()
                    if (vehicleNumber.isNotBlank()) payload.put("vehicleNumber", vehicleNumber)
                    payload.put("serviceArea", (registrationServiceArea?.selectedItem as? ServiceAreaOption)?.value.orEmpty())
                }
            }

            submit.isEnabled = false
            status.text = "सर्वर से संपर्क किया जा रहा है..."
            val endpoint = when {
                !register -> "auth/login"
                role == "seller" -> "auth/register-seller"
                role == "delivery" -> "auth/register-delivery"
                else -> "auth/register"
            }
            ApiClient.request(endpoint, method = "POST", body = payload) { result ->
                submit.isEnabled = true
                result.fold(
                    onSuccess = { response ->
                        if (register && role != "customer") {
                            status.text = response.optString(
                                "message",
                                "आपका आवेदन Owner की मंजूरी के लिए जमा हो गया है।"
                            )
                        } else {
                            val user = response.optJSONObject("user")
                            val returnedRole = user?.optString("role")?.lowercase()
                            val expectedRole = role.uppercase()
                            if (returnedRole != expectedRole.lowercase()) {
                                status.text = "इस ऐप के लिए सही भूमिका वाला अकाउंट उपलब्ध नहीं है।"
                            } else {
                                accessToken = response.optString("accessToken").takeIf { it.isNotBlank() }
                                if (accessToken == null) {
                                    status.text = "लॉगिन टोकन नहीं मिला। दोबारा प्रयास करें।"
                                } else {
                                    try {
                                        SessionStore.save(this@MainActivity, accessToken!!)
                                        showHome()
                                    } catch (_: Exception) {
                                        accessToken = null
                                        status.text = "सुरक्षित लॉगिन सहेजा नहीं जा सका। कृपया दोबारा प्रयास करें।"
                                    }
                                }
                            }
                        }
                    },
                    onFailure = { error ->
                        status.text = error.message ?: "अभी अनुरोध पूरा नहीं हो सका।"
                    }
                )
            }
        }
        page.addView(submit, itemParams())
        page.addView(status, itemParams())

        if (role == "customer" || role == "seller" || role == "delivery") {
            val switchButton = Button(this).apply {
                text = if (register) "पहले से अकाउंट है? लॉगिन करें" else "नया रजिस्ट्रेशन / आवेदन करें"
                setTextColor(navy)
                setOnClickListener { showAuthScreen(!register) }
            }
            page.addView(switchButton, itemParams())
        }

        if (!ApiClient.isConfigured()) {
            status.text = "Backend सर्वर अभी सेट नहीं है। लाइव लॉगिन शुरू करने से पहले सुरक्षित HTTPS सर्वर जोड़ना होगा।"
            submit.isEnabled = false
        }
        setContentView(scroll)
    }


    private fun showApprovalScreen(showSellers: Boolean) {
        val pageTitle = if (showSellers) "Seller Approvals" else "Delivery Approvals"
        val scroll = ScrollView(this).apply {
            setBackgroundColor(backgroundColor)
            isFillViewport = true
        }
        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(22), dp(20), dp(30))
        }
        scroll.addView(page)
        addHeader(page, pageTitle)
        val status = makeText("लंबित आवेदन लोड हो रहे हैं...", 14, muted, false).apply {
            setPadding(0, dp(16), 0, dp(12))
        }
        page.addView(status)

        fun loadApplications() {
            status.text = "लंबित आवेदन लोड हो रहे हैं..."
            ApiClient.request("owner/approvals?status=PENDING&limit=100&offset=0", accessToken = accessToken) { result ->
                page.removeViews(5, (page.childCount - 5).coerceAtLeast(0))
                result.fold(
                    onSuccess = { response ->
                        val key = if (showSellers) "sellers" else "deliveryPartners"
                        val applications = response.optJSONArray(key)
                        if (applications == null || applications.length() == 0) {
                            status.text = "अभी कोई लंबित आवेदन नहीं है।"
                        } else {
                            status.text = "कुल लंबित आवेदन: ${applications.length()}"
                            for (index in 0 until applications.length()) {
                                val applicant = applications.optJSONObject(index) ?: continue
                                val userId = applicant.optInt("user_id")
                                val name = applicant.optString("full_name")
                                val phone = applicant.optString("phone")
                                val serviceArea = applicant.optString("service_area")
                                val details = if (showSellers) {
                                    val loginStatus = if (applicant.optBoolean("is_active")) "लॉगिन: सक्रिय" else "लॉगिन: Owner की मंजूरी तक बंद"
                                    "व्यवसाय: ${applicant.optString("business_name")}\nPickup पता: ${applicant.optString("pickup_address")}\n$loginStatus"
                                } else {
                                    "वाहन: ${applicant.optString("vehicle_type")}\nनंबर: ${applicant.optString("vehicle_number")}"
                                }
                                val card = LinearLayout(this@MainActivity).apply {
                                    orientation = LinearLayout.VERTICAL
                                    setPadding(dp(14), dp(14), dp(14), dp(14))
                                    background = rounded(white, 12)
                                    elevation = dp(1).toFloat()
                                }
                                card.addView(makeText(name, 16, navy, true))
                                card.addView(makeText("मोबाइल: $phone\nसेवा क्षेत्र: $serviceArea\n$details", 14, muted, false).apply {
                                    setPadding(0, dp(8), 0, dp(10))
                                })
                                val actions = LinearLayout(this@MainActivity).apply {
                                    orientation = LinearLayout.HORIZONTAL
                                    gravity = Gravity.CENTER_VERTICAL
                                }
                                val approve = Button(this@MainActivity).apply {
                                    text = "मंजूर करें"
                                    setTextColor(white)
                                    backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
                                    setOnClickListener {
                                        AlertDialog.Builder(this@MainActivity)
                                            .setTitle("आवेदन मंजूर करें?")
                                            .setMessage("मंजूरी के बाद यह खाता सक्रिय हो जाएगा और आवेदक लॉगिन कर सकेगा।")
                                            .setNegativeButton("वापस", null)
                                            .setPositiveButton("मंजूर करें") { _, _ ->
                                                updateApplicantApproval(showSellers, userId, "APPROVED", status, ::loadApplications)
                                            }
                                            .show()
                                    }
                                }
                                val reject = Button(this@MainActivity).apply {
                                    text = "अस्वीकार करें"
                                    setTextColor(white)
                                    backgroundTintList = android.content.res.ColorStateList.valueOf(Color.DKGRAY)
                                    setOnClickListener {
                                        AlertDialog.Builder(this@MainActivity)
                                            .setTitle("आवेदन अस्वीकार करें?")
                                            .setMessage("यह आवेदन अस्वीकार होगा और खाता लॉगिन नहीं कर सकेगा।")
                                            .setNegativeButton("वापस", null)
                                            .setPositiveButton("अस्वीकार करें") { _, _ ->
                                                updateApplicantApproval(showSellers, userId, "REJECTED", status, ::loadApplications)
                                            }
                                            .show()
                                    }
                                }
                                actions.addView(approve, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
                                actions.addView(reject, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
                                card.addView(actions)
                                page.addView(card, itemParams())
                            }
                        }
                    },
                    onFailure = { error -> status.text = error.message ?: "आवेदन लोड नहीं हो सके।" }
                )
            }
        }

        val backButton = Button(this).apply {
            text = "मुख्य पेज पर वापस जाएँ"
            setTextColor(white)
            backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
            setOnClickListener { showHome() }
        }
        page.addView(backButton, itemParams())
        setContentView(scroll)
        if (accessToken.isNullOrBlank()) {
            status.text = "Owner लॉगिन जरूरी है।"
        } else {
            loadApplications()
        }
    }

    private fun updateApplicantApproval(
        isSeller: Boolean,
        userId: Int,
        approvalStatus: String,
        statusView: TextView,
        refresh: () -> Unit
    ) {
        if (userId <= 0) {
            statusView.text = "आवेदन की पहचान सही नहीं है।"
            return
        }
        val route = if (isSeller) "owner/sellers/$userId/approval" else "owner/delivery-partners/$userId/approval"
        val body = JSONObject().put("status", approvalStatus)
        statusView.text = "Owner का निर्णय सेव हो रहा है..."
        ApiClient.request(route, method = "PATCH", accessToken = accessToken, body = body) { result ->
            result.fold(
                onSuccess = {
                    statusView.text = if (approvalStatus == "APPROVED") "आवेदन मंजूर हुआ।" else "आवेदन अस्वीकार हुआ।"
                    refresh()
                },
                onFailure = { error -> statusView.text = error.message ?: "निर्णय सेव नहीं हो सका।" }
            )
        }
    }


    private fun showBookingScreen() {
        val scroll = ScrollView(this).apply {
            setBackgroundColor(backgroundColor)
            isFillViewport = true
        }
        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(22), dp(20), dp(30))
        }
        scroll.addView(page)
        val isSellerBooking = BuildConfig.APP_ROLE == "seller"
        addHeader(page, if (isSellerBooking) "Seller Parcel Booking" else "Book a Parcel")
        addContextualHelp(
            page,
            "पार्सल बुकिंग में सहायता",
            "सही Pickup और Delivery क्षेत्र तथा PIN भरें। पार्सल का सही वजन, सामग्री और प्राप्तकर्ता का मोबाइल दर्ज करें। केवल अनुमत गैर-नाशवान सामान भेजें। कीमत Owner की पुष्टि के बाद तय होगी। भुगतान के लिए केवल CASH या कंपनी द्वारा दिखाया गया UPI QR उपयोग करें।"
        )
        page.addView(makeText(
            if (isSellerBooking) "ग्राहक और पार्सल की सही जानकारी भरें। यह बुकिंग आपके Seller खाते से जुड़ेगी। कीमत Owner की पुष्टि के बाद बताई जाएगी।"
            else "सभी जानकारी सही भरें। कीमत Owner की पुष्टि के बाद बताई जाएगी。",
            14, muted, false
        ).apply {
            setPadding(0, dp(16), 0, dp(12))
        })

        val fields = linkedMapOf<String, EditText>()
        fun field(key: String, hint: String, numeric: Boolean = false) {
            val input = EditText(this).apply {
                this.hint = hint
                isSingleLine = false
                if (numeric) inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL
                setPadding(dp(12), dp(12), dp(12), dp(12))
                background = rounded(white, 10)
            }
            fields[key] = input
            page.addView(input, itemParams())
        }
        fun suggestionField(key: String, hint: String): AutoCompleteTextView {
            val input = AutoCompleteTextView(this).apply {
                this.hint = hint
                threshold = 1
                setPadding(dp(12), dp(12), dp(12), dp(12))
                background = rounded(white, 10)
                setAdapter(ArrayAdapter(this@MainActivity, android.R.layout.simple_dropdown_item_1line, mutableListOf<String>()))
            }
            fields[key] = input
            page.addView(input, itemParams())
            return input
        }

        field("senderName", "भेजने वाले का नाम")
        field("senderPhone", "भेजने वाले का मोबाइल नंबर", true)
        field("pickupAddress", "Pickup का पूरा पता / वार्ड / मोहल्ला")
        var pickupGpsLatitude: Double? = null
        var pickupGpsLongitude: Double? = null
        var pickupGpsAccuracyMeters: Double? = null
        val pickupGpsStatus = makeText("GPS लोकेशन अभी दर्ज नहीं हुई है।", 13, muted, false)
        page.addView(Button(this).apply {
            text = "मेरी वर्तमान Pickup GPS लोकेशन दर्ज करें"
            setOnClickListener {
                pickupGpsStatus.text = "आपकी अनुमति से GPS लोकेशन ली जा रही है..."
                capturePickupLocation { location ->
                    if (location != null && location.latitude in -90.0..90.0 && location.longitude in -180.0..180.0) {
                        pickupGpsLatitude = location.latitude
                        pickupGpsLongitude = location.longitude
                        pickupGpsAccuracyMeters = location.accuracy.toDouble().takeIf { it >= 0.0 }
                        pickupGpsStatus.text = "Pickup GPS लोकेशन दर्ज हुई (सटीकता लगभग ${location.accuracy.toInt()} मीटर)।"
                    } else {
                        pickupGpsLatitude = null
                        pickupGpsLongitude = null
                        pickupGpsAccuracyMeters = null
                        pickupGpsStatus.text = "GPS लोकेशन नहीं मिली। पता हाथ से भरें या दोबारा कोशिश करें।"
                    }
                }
            }
        }, itemParams())
        page.addView(pickupGpsStatus, itemParams())
        val pickupLocalityInput = suggestionField("pickupLocality", "Pickup गाँव / मोहल्ला चुनें या लिखें")
        val pickupPostOfficeInput = suggestionField("pickupPostOffice", "Pickup पोस्ट ऑफिस चुनें")
        val serviceAreaCodes = listOf(
            "", "PURNIA_EAST", "KASBA", "AMOUR", "BAISA", "BAISI", "BANMANKHI",
            "BARHARA_KOTHI", "BHAWANIPUR", "DAGARUA", "DHAMDAHA", "JALALGARH",
            "KRITYANAND_NAGAR", "RUPAULI", "SRINAGAR"
        )
        val serviceAreaLabels = listOf(
            "प्रखंड चुनें", "पूर्णिया पूर्व", "कसबा", "अमौर", "बैसा", "बैसी",
            "बनमनखी", "बरहरा कोठी", "भवानीपुर", "डगरुआ", "धमदाहा", "जलालगढ़",
            "कृत्यानंद नगर", "रूपौली", "श्रीनगर"
        )
        fun addAreaPicker(label: String): Spinner {
            page.addView(makeText(label, 14, navy, true).apply {
                setPadding(0, dp(10), 0, dp(5))
            })
            val picker = Spinner(this).apply {
                adapter = ArrayAdapter(this@MainActivity, android.R.layout.simple_spinner_dropdown_item, serviceAreaLabels)
                setPadding(dp(8), dp(8), dp(8), dp(8))
                background = rounded(white, 10)
            }
            page.addView(picker, itemParams())
            return picker
        }
        val pickupAreaPicker = addAreaPicker("Pickup क्षेत्र चुनें")
        field("pickupPincode", "Pickup का 6 अंकों वाला PIN Code", true)
        field("receiverName", "पाने वाले का नाम")
        field("receiverPhone", "पाने वाले का मोबाइल नंबर", true)
        field("deliveryAddress", "Delivery का पूरा पता / वार्ड / मोहल्ला")
        val deliveryLocalityInput = suggestionField("deliveryLocality", "Delivery गाँव / मोहल्ला चुनें या लिखें")
        val deliveryPostOfficeInput = suggestionField("deliveryPostOffice", "Delivery पोस्ट ऑफिस चुनें")
        val deliveryAreaPicker = addAreaPicker("Delivery प्रखंड चुनें")
        field("deliveryPincode", "Delivery का 6 अंकों वाला PIN Code", true)
        var deliveryGpsLatitude: Double? = null
        var deliveryGpsLongitude: Double? = null
        var deliveryGpsAccuracyMeters: Double? = null
        val deliveryGpsStatus = makeText("प्राप्तकर्ता की GPS लोकेशन वैकल्पिक है।", 13, muted, false)
        page.addView(Button(this).apply {
            text = "प्राप्तकर्ता की सहमति से Delivery GPS दर्ज करें"
            setOnClickListener {
                AlertDialog.Builder(this@MainActivity)
                    .setTitle("प्राप्तकर्ता की अनुमति")
                    .setMessage("यह लोकेशन इसी फोन की वर्तमान लोकेशन होगी। आगे बढ़ने से पहले सुनिश्चित करें कि प्राप्तकर्ता स्वयं इस फोन पर मौजूद हैं और उन्होंने अपनी Delivery लोकेशन साझा करने की स्पष्ट अनुमति दी है।")
                    .setNegativeButton("अभी नहीं", null)
                    .setPositiveButton("प्राप्तकर्ता की अनुमति है") { _, _ ->
                        deliveryGpsStatus.text = "अनुमति के बाद GPS लोकेशन ली जा रही है..."
                        capturePickupLocation { location ->
                            if (location != null && location.latitude in -90.0..90.0 && location.longitude in -180.0..180.0) {
                                deliveryGpsLatitude = location.latitude
                                deliveryGpsLongitude = location.longitude
                                deliveryGpsAccuracyMeters = location.accuracy.toDouble().takeIf { it >= 0.0 }
                                deliveryGpsStatus.text = "Delivery GPS दर्ज हुई (सटीकता लगभग ${location.accuracy.toInt()} मीटर)।"
                            } else {
                                deliveryGpsLatitude = null
                                deliveryGpsLongitude = null
                                deliveryGpsAccuracyMeters = null
                                deliveryGpsStatus.text = "Delivery GPS नहीं मिली। प्राप्तकर्ता से सही Map Pin साझा करने को कहें।"
                            }
                        }
                    }
                    .show()
            }
        }, itemParams())
        page.addView(deliveryGpsStatus, itemParams())

        fun loadVerifiedLocalities(blockPicker: Spinner, localityInput: AutoCompleteTextView,
                                   postOfficeInput: AutoCompleteTextView, pinInput: EditText) {
            val blockCode = serviceAreaCodes.getOrNull(blockPicker.selectedItemPosition).orEmpty()
            if (blockCode.isBlank()) return
            localityInput.setText("")
            postOfficeInput.setText("")
            pinInput.setText("")
            localityInput.setAdapter(ArrayAdapter(this, android.R.layout.simple_dropdown_item_1line, mutableListOf<String>()))
            postOfficeInput.setAdapter(ArrayAdapter(this, android.R.layout.simple_dropdown_item_1line, mutableListOf<String>()))
            ApiClient.request("bookings/serviceable-localities?block=$blockCode", accessToken = accessToken) { result ->
                result.onSuccess { response ->
                    val rows = response.optJSONArray("localities")
                    val names = mutableListOf<String>()
                    if (rows != null) for (index in 0 until rows.length()) {
                        val name = rows.optJSONObject(index)?.optString("localityName").orEmpty()
                        if (name.isNotBlank() && name !in names) names.add(name)
                    }
                    localityInput.setAdapter(ArrayAdapter(this, android.R.layout.simple_dropdown_item_1line, names))
                    if (names.isEmpty()) Toast.makeText(this, "इस प्रखंड में अभी कोई सत्यापित इलाका सक्रिय नहीं है।", Toast.LENGTH_LONG).show()
                }.onFailure { error ->
                    Toast.makeText(this, error.message ?: "सत्यापित इलाके लोड नहीं हुए।", Toast.LENGTH_LONG).show()
                }
            }
        }
        fun loadVerifiedPostOffices(blockPicker: Spinner, localityInput: AutoCompleteTextView,
                                    postOfficeInput: AutoCompleteTextView, pinInput: EditText) {
            val blockCode = serviceAreaCodes.getOrNull(blockPicker.selectedItemPosition).orEmpty()
            val localityName = localityInput.text.toString().trim()
            if (blockCode.isBlank() || localityName.length < 2) return
            postOfficeInput.setText("")
            pinInput.setText("")
            ApiClient.request(
                "bookings/serviceable-localities?block=$blockCode&locality=${android.net.Uri.encode(localityName)}",
                accessToken = accessToken
            ) { result ->
                result.onSuccess { response ->
                    val rows = response.optJSONArray("localities")
                    val offices = mutableListOf<String>()
                    val pinByOffice = mutableMapOf<String, String>()
                    if (rows != null) for (index in 0 until rows.length()) {
                        val item = rows.optJSONObject(index) ?: continue
                        val office = item.optString("postOfficeName")
                        if (office.isNotBlank() && office !in offices) offices.add(office)
                        pinByOffice[office] = item.optString("pincode")
                    }
                    postOfficeInput.setAdapter(ArrayAdapter(this, android.R.layout.simple_dropdown_item_1line, offices))
                    postOfficeInput.setOnItemClickListener { _, _, position, _ ->
                        pinInput.setText(pinByOffice[offices.getOrNull(position)].orEmpty())
                    }
                    if (offices.isEmpty()) Toast.makeText(this, "इस गाँव/मोहल्ले का सत्यापित पोस्ट ऑफिस उपलब्ध नहीं है।", Toast.LENGTH_LONG).show()
                }.onFailure { error ->
                    Toast.makeText(this, error.message ?: "पोस्ट ऑफिस लोड नहीं हुआ।", Toast.LENGTH_LONG).show()
                }
            }
        }
        pickupAreaPicker.onItemSelectedListener = object : android.widget.AdapterView.OnItemSelectedListener {
            override fun onNothingSelected(parent: android.widget.AdapterView<*>?) = Unit
            override fun onItemSelected(parent: android.widget.AdapterView<*>?, view: View?, position: Int, id: Long) {
                loadVerifiedLocalities(pickupAreaPicker, pickupLocalityInput, pickupPostOfficeInput, fields["pickupPincode"]!!)
            }
        }
        deliveryAreaPicker.onItemSelectedListener = object : android.widget.AdapterView.OnItemSelectedListener {
            override fun onNothingSelected(parent: android.widget.AdapterView<*>?) = Unit
            override fun onItemSelected(parent: android.widget.AdapterView<*>?, view: View?, position: Int, id: Long) {
                loadVerifiedLocalities(deliveryAreaPicker, deliveryLocalityInput, deliveryPostOfficeInput, fields["deliveryPincode"]!!)
            }
        }
        pickupLocalityInput.setOnItemClickListener { _, _, _, _ ->
            loadVerifiedPostOffices(pickupAreaPicker, pickupLocalityInput, pickupPostOfficeInput, fields["pickupPincode"]!!)
        }
        deliveryLocalityInput.setOnItemClickListener { _, _, _, _ ->
            loadVerifiedPostOffices(deliveryAreaPicker, deliveryLocalityInput, deliveryPostOfficeInput, fields["deliveryPincode"]!!)
        }

        val categoryCodes = listOf(
            "", "PACKAGED_FOOD", "GRAINS_PULSES", "SPICES_MASALA", "PERSONAL_CARE",
            "HOME_CLEANING", "STATIONERY", "ELECTRONICS_ACCESSORIES", "HARDWARE_UTENSILS"
        )
        val categoryLabels = listOf(
            "सामान की श्रेणी चुनें", "पैकेट वाला खाद्य सामान", "अनाज और दालें", "मसाले",
            "पर्सनल केयर", "घर की सफाई का सामान", "स्टेशनरी", "इलेक्ट्रॉनिक एक्सेसरीज़", "हार्डवेयर और बर्तन"
        )
        page.addView(makeText("सामान की श्रेणी", 14, navy, true).apply {
            setPadding(0, dp(10), 0, dp(5))
        })
        val categorySpinner = Spinner(this).apply {
            adapter = ArrayAdapter(this@MainActivity, android.R.layout.simple_spinner_dropdown_item, categoryLabels)
            setPadding(dp(8), dp(8), dp(8), dp(8))
            background = rounded(white, 10)
        }
        page.addView(categorySpinner, itemParams())

        field("itemDescription", "सामान का विवरण")
        field("weightKg", "वजन किलो में (जैसे 2.5)", true)

        page.addView(makeText("भुगतान का तरीका", 14, navy, true).apply {
            setPadding(0, dp(10), 0, dp(5))
        })
        val paymentSpinner = Spinner(this).apply {
            adapter = ArrayAdapter(
                this@MainActivity, android.R.layout.simple_spinner_dropdown_item,
                listOf("भुगतान चुनें", "Cash (नकद)", "UPI")
            )
            setPadding(dp(8), dp(8), dp(8), dp(8))
            background = rounded(white, 10)
        }
        page.addView(paymentSpinner, itemParams())

        val bookingQrImage = ImageView(this).apply {
            visibility = View.GONE
            adjustViewBounds = true
            scaleType = ImageView.ScaleType.FIT_CENTER
            contentDescription = "NAJAKAT EXPRESS parcel tracking QR"
            setPadding(dp(12), dp(12), dp(12), dp(12))
            background = rounded(white, 10)
        }
        val status = makeText("", 14, muted, false).apply {
            setPadding(dp(8), dp(12), dp(8), dp(12))
        }
        val shareTrackingButton = Button(this).apply {
            text = "सुरक्षित Tracking जानकारी साझा करें"
            visibility = View.GONE
            setOnClickListener {
                val token = tag as? String
                if (token.isNullOrBlank() || !token.matches(Regex("^[A-Za-z0-9_-]{43}$"))) {
                    status.text = "साझा करने के लिए सुरक्षित Tracking Token उपलब्ध नहीं है।"
                } else {
                    val trackingId = contentDescription?.toString().orEmpty()
                    val shareText = "NAJAKAT EXPRESS पार्सल Tracking\nTracking ID: $trackingId\nसुरक्षित Tracking Token: $token\n\nइस Token को केवल पार्सल के सही प्राप्तकर्ता के साथ साझा करें।"
                    val sendIntent = android.content.Intent(android.content.Intent.ACTION_SEND).apply {
                        type = "text/plain"
                        putExtra(android.content.Intent.EXTRA_TEXT, shareText)
                    }
                    startActivity(android.content.Intent.createChooser(sendIntent, "Tracking जानकारी साझा करें"))
                }
            }
        }
        val submit = Button(this).apply {
            text = "बुकिंग अनुरोध भेजें"
            setTextColor(white)
            backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
        }
        submit.setOnClickListener {
            val values = fields.mapValues { it.value.text.toString().trim() }
            val weight = values["weightKg"]?.toDoubleOrNull()
            val category = categoryCodes.getOrNull(categorySpinner.selectedItemPosition).orEmpty()
            val pickupArea = serviceAreaCodes.getOrNull(pickupAreaPicker.selectedItemPosition).orEmpty()
            val deliveryArea = serviceAreaCodes.getOrNull(deliveryAreaPicker.selectedItemPosition).orEmpty()
            val payment = when (paymentSpinner.selectedItemPosition) {
                1 -> "CASH"
                2 -> "UPI"
                else -> ""
            }
            if (values.values.any { it.isBlank() } || weight == null || weight <= 0.0 ||
                category.isBlank() || pickupArea.isBlank() || deliveryArea.isBlank() ||
                !values["pickupPincode"].orEmpty().matches(Regex("^\\d{6}$")) ||
                !values["deliveryPincode"].orEmpty().matches(Regex("^\\d{6}$")) || payment.isBlank()) {
                status.text = "सभी जानकारी भरें और सामान की श्रेणी तथा भुगतान का तरीका चुनें।"
                return@setOnClickListener
            }
            val body = JSONObject()
                .put("senderName", values["senderName"])
                .put("senderPhone", values["senderPhone"])
                .put("pickupAddress", values["pickupAddress"])
                .put("pickupLocality", values["pickupLocality"])
                .put("pickupPostOffice", values["pickupPostOffice"])
                .put("pickupArea", pickupArea)
                .put("pickupPincode", values["pickupPincode"])
                .put("receiverName", values["receiverName"])
                .put("receiverPhone", values["receiverPhone"])
                .put("deliveryAddress", values["deliveryAddress"])
                .put("deliveryLocality", values["deliveryLocality"])
                .put("deliveryPostOffice", values["deliveryPostOffice"])
                .put("deliveryArea", deliveryArea)
                .put("deliveryPincode", values["deliveryPincode"])
                .put("itemCategory", category)
                .put("itemDescription", values["itemDescription"])
                .put("weightKg", weight)
                .put("paymentMethod", payment)
            if (pickupGpsLatitude != null && pickupGpsLongitude != null) {
                body.put("pickupLatitude", pickupGpsLatitude)
                    .put("pickupLongitude", pickupGpsLongitude)
                    .put("pickupLocationConsent", true)
                pickupGpsAccuracyMeters?.let { body.put("pickupAccuracyMeters", it) }
            }
            if (deliveryGpsLatitude != null && deliveryGpsLongitude != null) {
                body.put("deliveryLatitude", deliveryGpsLatitude)
                    .put("deliveryLongitude", deliveryGpsLongitude)
                    .put("deliveryLocationConsent", true)
                deliveryGpsAccuracyMeters?.let { body.put("deliveryAccuracyMeters", it) }
            }

            submit.isEnabled = false
            bookingQrImage.visibility = View.GONE
            shareTrackingButton.visibility = View.GONE
            shareTrackingButton.tag = null
            shareTrackingButton.contentDescription = null
            status.text = "बुकिंग अनुरोध भेजा जा रहा है..."
            ApiClient.request("bookings", method = "POST", accessToken = accessToken, body = body) { result ->
                submit.isEnabled = true
                result.fold(
                    onSuccess = { response ->
                        val publicToken = response.optString("publicTrackingToken")
                        if (publicToken.matches(Regex("^[A-Za-z0-9_-]{43}$"))) {
                            runCatching { createSecureTrackingQr(publicToken) }
                                .onSuccess { bitmap ->
                                    bookingQrImage.setImageBitmap(bitmap)
                                    bookingQrImage.visibility = View.VISIBLE
                                }
                                .onFailure { bookingQrImage.visibility = View.GONE }
                        }
                        val trackingId = response.optString("trackingId")
                        if (publicToken.matches(Regex("^[A-Za-z0-9_-]{43}$"))) {
                            shareTrackingButton.tag = publicToken
                            shareTrackingButton.contentDescription = trackingId
                            shareTrackingButton.visibility = View.VISIBLE
                        }
                        val tokenLine = if (publicToken.matches(Regex("^[A-Za-z0-9_-]{43}$"))) {
                            "\\nसुरक्षित Tracking QR तैयार है। इसे या नीचे दिए साझा विकल्प का उपयोग करें।"
                        } else {
                            "\\nसुरक्षित Tracking Token अभी उपलब्ध नहीं हुआ; Customer लॉगिन के बाद इसे फिर जारी किया जा सकता है।"
                        }
                        status.text = if (payment == "UPI") {
                            "बुकिंग अनुरोध प्राप्त हुआ।\nTracking ID: ${response.optString("trackingId")}$tokenLine\nस्थिति: Owner की कीमत की पुष्टि बाकी है।\nध्यान दें: UPI payment gateway अभी जुड़ा नहीं है। इस बुकिंग का UPI भुगतान pending रहेगा; भुगतान पूरा होने का दावा न करें।"
                        } else {
                            "बुकिंग अनुरोध प्राप्त हुआ।\nTracking ID: ${response.optString("trackingId")}$tokenLine\nस्थिति: Owner की कीमत की पुष्टि बाकी है।"
                        }
                        status.setTextIsSelectable(true)
                    },
                    onFailure = { error -> status.text = error.message ?: "बुकिंग नहीं हो सकी।" }
                )
            }
        }
        page.addView(submit, itemParams())
        page.addView(status, itemParams())
        page.addView(shareTrackingButton, itemParams())
        page.addView(bookingQrImage, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, dp(300)
        ))
        val backButton = Button(this).apply {
            text = "मुख्य पेज पर वापस जाएँ"
            setTextColor(white)
            backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
            setOnClickListener { showHome() }
        }
        page.addView(backButton, itemParams())
        if (accessToken.isNullOrBlank()) {
            status.text = if (isSellerBooking) "पहले Owner-approved Seller लॉगिन करें।" else "पहले Customer लॉगिन करें।"
            submit.isEnabled = false
        } else if (!ApiClient.isConfigured()) {
            status.text = "Backend HTTPS सर्वर सेट होने के बाद बुकिंग शुरू होगी।"
            submit.isEnabled = false
        }
        setContentView(scroll)
    }

    /**
     * Scan a merchant UPI QR and show its details before the user chooses
     * whether to hand the URI to an installed UPI app. Scanning never records
     * a payment as successful; only a verified backend/provider confirmation can.
     */
    private fun showCustomerUpiQrScanner() {
        if (BuildConfig.APP_ROLE != "customer" || accessToken.isNullOrBlank()) {
            showMessage("UPI QR स्कैन करने के लिए Customer लॉगिन जरूरी है।")
            return
        }
        val options = GmsBarcodeScannerOptions.Builder()
            .setBarcodeFormats(Barcode.FORMAT_QR_CODE)
            .enableAutoZoom()
            .build()
        GmsBarcodeScanning.getClient(this, options)
            .startScan()
            .addOnSuccessListener { barcode ->
                val raw = barcode.rawValue?.trim().orEmpty()
                val uri = runCatching { android.net.Uri.parse(raw) }.getOrNull()
                val payeeVpa = uri?.getQueryParameter("pa")?.trim().orEmpty()
                val payeeName = uri?.getQueryParameter("pn")?.trim().orEmpty()
                val amountText = uri?.getQueryParameter("am")?.trim().orEmpty()
                val currency = uri?.getQueryParameter("cu")?.trim()?.uppercase().orEmpty()
                val amount = amountText.toBigDecimalOrNull()
                val validVpa = payeeVpa.matches(Regex("^[A-Za-z0-9._-]{2,256}@[A-Za-z]{2,64}$"))
                if (uri == null || !raw.startsWith("upi://", ignoreCase = true) ||
                    !uri.scheme.equals("upi", ignoreCase = true) ||
                    !uri.host.equals("pay", ignoreCase = true) ||
                    !validVpa || payeeName.isBlank() ||
                    (amountText.isNotBlank() && (amount == null || amount <= java.math.BigDecimal.ZERO)) ||
                    (currency.isNotBlank() && currency != "INR")) {
                    showMessage("यह मान्य और समर्थित UPI भुगतान QR नहीं है। किसी अनजान QR से भुगतान न करें।")
                    return@addOnSuccessListener
                }
                val details = buildString {
                    append("प्राप्तकर्ता: ").append(payeeName).append("\n")
                    append("UPI ID: ").append(payeeVpa).append("\n")
                    append("राशि: ").append(if (amount == null) "QR में तय नहीं" else "₹$amount")
                    append("\n\nभुगतान करने से पहले UPI ऐप में प्राप्तकर्ता और राशि दोबारा जाँचें।")
                }
                AlertDialog.Builder(this)
                    .setTitle("UPI QR की जानकारी")
                    .setMessage(details)
                    .setNegativeButton("रद्द करें", null)
                    .setPositiveButton("UPI ऐप में खोलें") { _, _ ->
                        try {
                            startActivity(android.content.Intent(android.content.Intent.ACTION_VIEW, uri))
                        } catch (_: Exception) {
                            showMessage("इस फोन में कोई समर्थित UPI ऐप उपलब्ध नहीं मिला।")
                        }
                    }
                    .show()
            }
            .addOnCanceledListener {
                // User cancelled the scanner; no payment or parcel state changes.
            }
            .addOnFailureListener { error ->
                showMessage(error.message ?: "UPI QR स्कैनर शुरू नहीं हो सका।")
            }
    }


    /**
     * Customer delivery overview is a dedicated page, separate from booking history.
     * All parcel states are read from the authenticated backend response.
     */
    private fun showCustomerDeliveryOverviewScreen() {
        val scroll = ScrollView(this).apply { setBackgroundColor(backgroundColor); isFillViewport = true }
        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(22), dp(20), dp(30))
        }
        scroll.addView(page)
        addHeader(page, "Pickup & Delivery")
        addContextualHelp(page, "Pickup और Delivery", "हर पार्सल की Pickup और Delivery स्थिति सर्वर से जाँची जाती है। Tracking ID और स्थिति मिलाएँ। देरी होने पर Help & Support में शिकायत दर्ज करें।")
        val status = makeText("डिलीवरी की स्थिति लोड हो रही है...", 14, muted, false)
        page.addView(status, itemParams())
        val list = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        page.addView(list, itemParams())
        lateinit var load: () -> Unit
        page.addView(Button(this).apply { text = "Refresh"; setOnClickListener { load() } }, itemParams())
        page.addView(Button(this).apply { text = "मुख्य पेज पर वापस जाएँ"; setOnClickListener { showHome() } }, itemParams())
        setContentView(scroll)
        if (accessToken.isNullOrBlank()) { status.text = "पहले Customer लॉगिन करें।"; return }
        load = {
            status.text = "डिलीवरी की स्थिति लोड हो रही है..."
            list.removeAllViews()
            ApiClient.request("parcels?limit=50&page=1", accessToken = accessToken) { result ->
                result.fold(
                    onSuccess = { response ->
                        val parcels = response.optJSONArray("parcels")
                        if (parcels == null || parcels.length() == 0) {
                            status.text = "अभी कोई पार्सल नहीं है।"
                        } else {
                            status.text = "आपके Pickup और Delivery रिकॉर्ड"
                            for (i in 0 until parcels.length()) {
                                val parcel = parcels.optJSONObject(i) ?: continue
                                val card = LinearLayout(this).apply {
                                    orientation = LinearLayout.VERTICAL
                                    setPadding(dp(14), dp(12), dp(14), dp(12))
                                    background = rounded(white, 12)
                                }
                                card.addView(makeText(parcel.optString("tracking_id"), 16, navy, true))
                                card.addView(makeText(
                                    "वर्तमान स्थिति: ${parcel.optString("status", "—")}\nप्राप्तकर्ता: ${parcel.optString("receiver_name", "—")}\nवजन: ${parcel.optDouble("weight_kg", 0.0)} kg",
                                    14, muted, false
                                ).apply { setPadding(0, dp(7), 0, dp(8)) })
                                card.addView(Button(this).apply {
                                    text = "Tracking देखें"
                                    setOnClickListener { showTrackingPage() }
                                })
                                list.addView(card, itemParams())
                            }
                        }
                    },
                    onFailure = { error -> status.text = error.message ?: "डिलीवरी रिकॉर्ड नहीं मिल सके।" }
                )
            }
        }
        load()
    }

    /**
     * Dedicated customer payment page. It displays backend payment states only;
     * it never treats a screenshot or an unverified UPI claim as payment proof.
     */
    private fun showCustomerPaymentOverviewScreen() {
        val scroll = ScrollView(this).apply { setBackgroundColor(backgroundColor); isFillViewport = true }
        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(22), dp(20), dp(30))
        }
        scroll.addView(page)
        addHeader(page, "Payment & Receipts")
        addContextualHelp(page, "भुगतान सहायता", "CASH या कंपनी के UPI QR से भुगतान करें। भुगतान तभी पूरा मानें जब ऐप में सत्यापित स्थिति दिखे।")
        val status = makeText("भुगतान रिकॉर्ड लोड हो रहे हैं...", 14, muted, false)
        page.addView(status, itemParams())
        val list = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        page.addView(list, itemParams())
        lateinit var load: () -> Unit
        page.addView(Button(this).apply { text = "Refresh"; setOnClickListener { load() } }, itemParams())
        page.addView(Button(this).apply { text = "मुख्य पेज पर वापस जाएँ"; setOnClickListener { showHome() } }, itemParams())
        setContentView(scroll)
        if (accessToken.isNullOrBlank()) { status.text = "पहले Customer लॉगिन करें।"; return }
        load = {
            status.text = "भुगतान रिकॉर्ड लोड हो रहे हैं..."
            list.removeAllViews()
            ApiClient.request("parcels?limit=50&page=1", accessToken = accessToken) { result ->
                result.fold(
                    onSuccess = { response ->
                        val parcels = response.optJSONArray("parcels")
                        if (parcels == null || parcels.length() == 0) {
                            status.text = "अभी कोई भुगतान रिकॉर्ड नहीं है।"
                        } else {
                            status.text = "पार्सल के भुगतान और रसीद"
                            for (i in 0 until parcels.length()) {
                                val parcel = parcels.optJSONObject(i) ?: continue
                                val tracking = parcel.optString("tracking_id")
                                val card = LinearLayout(this).apply {
                                    orientation = LinearLayout.VERTICAL
                                    setPadding(dp(14), dp(12), dp(14), dp(12))
                                    background = rounded(white, 12)
                                }
                                card.addView(makeText(tracking, 16, navy, true))
                                card.addView(makeText(
                                    "भुगतान स्थिति: ${parcel.optString("payment_status", "—")}\nतरीका: ${parcel.optString("payment_method", "—")}\nराशि: ₹${String.format("%.2f", parcel.optLong("final_amount_paise") / 100.0)}",
                                    14, muted, false
                                ).apply { setPadding(0, dp(7), 0, dp(8)) })
                                card.addView(Button(this).apply {
                                    text = "भुगतान / रसीद / रिफंड विवरण"
                                    setOnClickListener {
                                        isEnabled = false
                                        ApiClient.request("payments/parcel/$tracking", accessToken = accessToken) { paymentResult ->
                                            isEnabled = true
                                            paymentResult.fold(
                                                onSuccess = { payment ->
                                                    val message = buildString {
                                                        append("Tracking ID: $tracking\n")
                                                        append("स्थिति: ${payment.optString("paymentStatus", "—")}\n")
                                                        append("तरीका: ${payment.optString("paymentMethod", "—")}\n")
                                                        append("राशि: ₹${String.format("%.2f", payment.optLong("amountPaise") / 100.0)}\n\n")
                                                        val payments = payment.optJSONArray("payments")
                                                        if (payments == null || payments.length() == 0) append("अभी सत्यापित रसीद उपलब्ध नहीं है।")
                                                        else for (j in 0 until payments.length()) {
                                                            val entry = payments.optJSONObject(j) ?: continue
                                                            append("रसीद: ${entry.optString("receiptNumber", "—")}\n")
                                                            append("स्थिति: ${entry.optString("status", "—")}\n")
                                                            append("रकम: ₹${String.format("%.2f", entry.optLong("amountPaise") / 100.0)}\n\n")
                                                        }
                                                    }
                                                    AlertDialog.Builder(this@MainActivity).setTitle("भुगतान विवरण").setMessage(message).setPositiveButton("ठीक है", null).show()
                                                },
                                                onFailure = { error -> showMessage(error.message ?: "भुगतान विवरण नहीं मिल सका।") }
                                            )
                                        }
                                    }
                                })
                                list.addView(card, itemParams())
                            }
                        }
                    },
                    onFailure = { error -> status.text = error.message ?: "भुगतान रिकॉर्ड नहीं मिल सके।" }
                )
            }
        }
        load()
    }

    private fun showCustomerBookingsScreen() {
        val scroll = ScrollView(this).apply {
            setBackgroundColor(backgroundColor)
            isFillViewport = true
        }
        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(22), dp(20), dp(30))
        }
        scroll.addView(page)
        addHeader(page, "Booking History")
        addContextualHelp(
            page,
            "बुकिंग और Tracking सहायता",
            "हर पार्सल की NRK Tracking ID सुरक्षित रखें। सूची Refresh करके नवीनतम स्थिति देखें। भुगतान तभी पूरा मानें जब ऐप में पुष्टि दिखे। समस्या होने पर Help & Support में Tracking ID के साथ अनुरोध दर्ज करें।"
        )
        val status = makeText("आपकी बुकिंग लोड हो रही हैं...", 14, muted, false).apply {
            setPadding(0, dp(16), 0, dp(12))
        }
        page.addView(status)
        val back = Button(this).apply {
            text = "मुख्य पेज पर वापस जाएँ"
            setTextColor(white)
            backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
            setOnClickListener { showHome() }
        }
        page.addView(back, itemParams())
        setContentView(scroll)
        if (accessToken.isNullOrBlank()) {
            status.text = "पहले Customer लॉगिन करें।"
            return
        }
        val pageSize = 20
        var currentPage = 1
        val bookingContainer = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        val pageInfo = makeText("", 13, muted, true)
        val controls = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        val previousPage = Button(this).apply { text = "पिछला पेज"; isEnabled = false }
        val nextPage = Button(this).apply { text = "अगला पेज"; isEnabled = false }
        controls.addView(previousPage, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
        controls.addView(nextPage, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
        page.addView(pageInfo, itemParams())
        page.addView(bookingContainer, itemParams())
        page.addView(controls, itemParams())

        fun loadCustomerBookings() {
            ApiClient.request("parcels?limit=$pageSize&page=$currentPage", accessToken = accessToken) { result ->
                result.fold(
                onSuccess = { response ->
                    val parcels = response.optJSONArray("parcels")
                    val pagination = response.optJSONObject("pagination")
                    val total = pagination?.optInt("total", parcels?.length() ?: 0) ?: (parcels?.length() ?: 0)
                    val hasMore = pagination?.optBoolean("hasMore", false) ?: false
                    bookingContainer.removeAllViews()
                    if (parcels == null || parcels.length() == 0) {
                        status.text = if (total == 0) "अभी आपके खाते में कोई पार्सल बुकिंग नहीं है।" else "इस पेज पर बुकिंग नहीं मिली।"
                        pageInfo.text = "कुल बुकिंग: $total"
                        previousPage.isEnabled = currentPage > 1
                        nextPage.isEnabled = false
                    } else {
                        status.text = "आपकी पार्सल बुकिंग"
                        pageInfo.text = "कुल $total में से ${(currentPage - 1) * pageSize + 1}–${(currentPage - 1) * pageSize + parcels.length()}"
                        previousPage.isEnabled = currentPage > 1
                        nextPage.isEnabled = hasMore
                        for (i in 0 until parcels.length()) {
                            val parcel = parcels.optJSONObject(i) ?: continue
                            val card = LinearLayout(this).apply {
                                orientation = LinearLayout.VERTICAL
                                setPadding(dp(14), dp(14), dp(14), dp(14))
                                background = rounded(white, 12)
                                elevation = dp(1).toFloat()
                            }
                            val tracking = parcel.optString("tracking_id")
                            card.addView(makeText(tracking, 16, navy, true))
                            card.addView(makeText(
                                "स्थिति: ${parcel.optString("status")}\nप्राप्तकर्ता: ${parcel.optString("receiver_name")}\nवजन: ${parcel.optDouble("weight_kg", 0.0)} kg\nभुगतान: ${parcel.optString("payment_status", "—")} (${parcel.optString("payment_method", "—")})\nकुल राशि: ₹${String.format("%.2f", parcel.optLong("final_amount_paise") / 100.0)}",
                                14, muted, false
                            ).apply { setPadding(0, dp(7), 0, dp(8)) })
                            val secureShare = Button(this).apply {
                                text = "सुरक्षित Tracking Token बनाएँ / साझा करें"
                                setOnClickListener {
                                    isEnabled = false
                                    ApiClient.request(
                                        "parcels/$tracking/tracking-token",
                                        method = "POST",
                                        accessToken = accessToken
                                    ) { tokenResult ->
                                        isEnabled = true
                                        tokenResult.fold(
                                            onSuccess = { tokenResponse ->
                                                val secureToken = tokenResponse.optString("publicTrackingToken")
                                                if (!secureToken.matches(Regex("^[A-Za-z0-9_-]{43}$"))) {
                                                    android.widget.Toast.makeText(this@MainActivity, "सुरक्षित Tracking Token नहीं मिला।", android.widget.Toast.LENGTH_LONG).show()
                                                } else {
                                                    val shareText = "NAJAKAT EXPRESS सुरक्षित पार्सल Tracking\nTracking ID: $tracking\nसुरक्षित Tracking Token: $secureToken\n\nइस जानकारी को केवल सही प्राप्तकर्ता के साथ साझा करें। Token किसी और को मिलने पर वह पार्सल की सीमित Tracking स्थिति देख सकता है।"
                                                    val sendIntent = android.content.Intent(android.content.Intent.ACTION_SEND).apply {
                                                        type = "text/plain"
                                                        putExtra(android.content.Intent.EXTRA_TEXT, shareText)
                                                    }
                                                    startActivity(android.content.Intent.createChooser(sendIntent, "सुरक्षित Tracking साझा करें"))
                                                }
                                            },
                                            onFailure = { error ->
                                                android.widget.Toast.makeText(this@MainActivity, error.message ?: "सुरक्षित Tracking लिंक नहीं बन सका।", android.widget.Toast.LENGTH_LONG).show()
                                            }
                                        )
                                    }
                                }
                            }
                            card.addView(secureShare)
                            val track = Button(this).apply {
                                text = "सुरक्षित Tracking Token दर्ज करें"
                                setOnClickListener {
                                    showTrackingPage()
                                }
                            }
                            card.addView(track)
                            val paymentDetails = Button(this).apply {
                                text = "भुगतान / रसीद / रिफंड विवरण"
                                setOnClickListener {
                                    ApiClient.request("payments/parcel/$tracking", accessToken = accessToken) { paymentResult ->
                                        paymentResult.fold(
                                            onSuccess = { payment ->
                                                fun rupees(paise: Long): String = String.format("₹%.2f", paise / 100.0)
                                                fun state(value: String): String = when (value) {
                                                    "PAID", "SUCCEEDED" -> "सफल / सत्यापित"
                                                    "PENDING", "CREATED", "PROCESSING" -> "लंबित"
                                                    "FAILED" -> "असफल"
                                                    "REFUNDED" -> "रिफंड पूरा"
                                                    "PARTIALLY_REFUNDED" -> "आंशिक रिफंड"
                                                    "REQUESTED" -> "रिफंड अनुरोध दर्ज"
                                                    "APPROVED" -> "रिफंड मंजूर"
                                                    "REJECTED" -> "रिफंड अस्वीकार"
                                                    "CANCELLED" -> "रद्द"
                                                    "EXPIRED" -> "समय समाप्त"
                                                    else -> value.ifBlank { "—" }
                                                }
                                                val details = StringBuilder()
                                                details.append("ट्रैकिंग ID: $tracking\n")
                                                details.append("भुगतान स्थिति: ${state(payment.optString("paymentStatus"))}\n")
                                                details.append("तरीका: ${payment.optString("paymentMethod", "—")}\n")
                                                details.append("कुल राशि: ${rupees(payment.optLong("amountPaise"))}\n\n")
                                                val payments = payment.optJSONArray("payments")
                                                details.append("भुगतान रिकॉर्ड\n")
                                                if (payments == null || payments.length() == 0) {
                                                    details.append("अभी कोई सत्यापित भुगतान रसीद उपलब्ध नहीं है।\n")
                                                } else {
                                                    for (index in 0 until payments.length()) {
                                                        val item = payments.optJSONObject(index) ?: continue
                                                        details.append("• ${rupees(item.optLong("amountPaise"))} — ${state(item.optString("status"))}\n")
                                                        details.append("  तरीका: ${item.optString("method", "—")}\n")
                                                        details.append("  रसीद: ${item.optString("receiptNumber").ifBlank { "अभी जारी नहीं" }}\n")
                                                        details.append("  संदर्भ: ${item.optString("transactionReference").ifBlank { "—" }}\n")
                                                    }
                                                }
                                                details.append("\nभुगतान की कोशिशें\n")
                                                val attempts = payment.optJSONArray("attempts")
                                                if (attempts == null || attempts.length() == 0) {
                                                    details.append("कोई ऑनलाइन भुगतान कोशिश दर्ज नहीं है।\n")
                                                } else {
                                                    for (index in 0 until attempts.length()) {
                                                        val item = attempts.optJSONObject(index) ?: continue
                                                        details.append("• ${item.optString("method")} — ${state(item.optString("status"))}\n")
                                                        val failure = item.optString("failureMessage")
                                                        if (failure.isNotBlank()) details.append("  कारण: $failure\n")
                                                    }
                                                }
                                                details.append("\nरिफंड रिकॉर्ड\n")
                                                val refunds = payment.optJSONArray("refunds")
                                                if (refunds == null || refunds.length() == 0) {
                                                    details.append("अभी कोई रिफंड अनुरोध दर्ज नहीं है।")
                                                } else {
                                                    for (index in 0 until refunds.length()) {
                                                        val item = refunds.optJSONObject(index) ?: continue
                                                        details.append("• ${rupees(item.optLong("amountPaise"))} — ${state(item.optString("status"))}\n")
                                                        details.append("  कारण: ${item.optString("reason", "—")}\n")
                                                    }
                                                }
                                                val paidPayment = (0 until (payments?.length() ?: 0))
                                                    .mapNotNull { payments?.optJSONObject(it) }
                                                    .firstOrNull { it.optString("status") == "PAID" || it.optString("status") == "PARTIALLY_REFUNDED" }
                                                val paymentDialog = android.app.AlertDialog.Builder(this@MainActivity)
                                                    .setTitle("भुगतान विवरण")
                                                    .setMessage(details.toString())
                                                    .setPositiveButton("ठीक है", null)
                                                if (paidPayment != null) {
                                                    paymentDialog.setNegativeButton("रिफंड अनुरोध") { _, _ ->
                                                        val form = LinearLayout(this@MainActivity).apply {
                                                            orientation = LinearLayout.VERTICAL
                                                            setPadding(dp(20), dp(8), dp(20), 0)
                                                        }
                                                        val amountInput = android.widget.EditText(this@MainActivity).apply {
                                                            hint = "रिफंड राशि (₹)"
                                                            inputType = android.text.InputType.TYPE_CLASS_NUMBER or android.text.InputType.TYPE_NUMBER_FLAG_DECIMAL
                                                            setText(String.format("%.2f", paidPayment.optLong("amountPaise") / 100.0))
                                                        }
                                                        val reasonInput = android.widget.EditText(this@MainActivity).apply {
                                                            hint = "रिफंड का कारण (कम से कम 4 अक्षर)"
                                                            minLines = 2
                                                            maxLines = 4
                                                        }
                                                        form.addView(amountInput)
                                                        form.addView(reasonInput)
                                                        android.app.AlertDialog.Builder(this@MainActivity)
                                                            .setTitle("रिफंड अनुरोध भेजें")
                                                            .setMessage("यह अनुरोध Owner की जाँच के लिए जाएगा। इससे अपने-आप पैसा वापस नहीं होगा।")
                                                            .setView(form)
                                                            .setNegativeButton("रद्द", null)
                                                            .setPositiveButton("अनुरोध भेजें") { _, _ ->
                                                                val rupeesValue = amountInput.text.toString().trim().toBigDecimalOrNull()
                                                                val reason = reasonInput.text.toString().trim()
                                                                val paiseValue = try {
                                                                    rupeesValue?.movePointRight(2)?.longValueExact()
                                                                } catch (_: Exception) { null }
                                                                if (paiseValue == null || paiseValue <= 0L || reason.length !in 4..500) {
                                                                    android.widget.Toast.makeText(this@MainActivity, "सही राशि और कम से कम 4 अक्षर का कारण लिखें।", android.widget.Toast.LENGTH_LONG).show()
                                                                } else {
                                                                    val requestBody = JSONObject().apply {
                                                                        put("paymentId", paidPayment.optLong("id"))
                                                                        put("amountPaise", paiseValue)
                                                                        put("reason", reason)
                                                                    }
                                                                    ApiClient.request(
                                                                        "payments/parcel/$tracking/refunds",
                                                                        method = "POST",
                                                                        accessToken = accessToken,
                                                                        body = requestBody
                                                                    ) { refundResult ->
                                                                        refundResult.fold(
                                                                            onSuccess = {
                                                                                android.widget.Toast.makeText(this@MainActivity, "रिफंड अनुरोध Owner की जाँच के लिए भेज दिया गया।", android.widget.Toast.LENGTH_LONG).show()
                                                                            },
                                                                            onFailure = { error ->
                                                                                android.app.AlertDialog.Builder(this@MainActivity)
                                                                                    .setTitle("रिफंड अनुरोध")
                                                                                    .setMessage(error.message ?: "अनुरोध भेजा नहीं जा सका।")
                                                                                    .setPositiveButton("ठीक है", null)
                                                                                    .show()
                                                                            }
                                                                        )
                                                                    }
                                                                }
                                                            }
                                                            .show()
                                                    }
                                                }
                                                paymentDialog.show()
                                            },
                                            onFailure = { error ->
                                                android.app.AlertDialog.Builder(this@MainActivity)
                                                    .setTitle("भुगतान विवरण")
                                                    .setMessage(error.message ?: "भुगतान विवरण अभी नहीं मिल सका।")
                                                    .setPositiveButton("ठीक है", null)
                                                    .show()
                                            }
                                        )
                                    }
                                }
                            }
                            card.addView(paymentDetails)
                            bookingContainer.addView(card, itemParams())
                        }
                    }
                },
                onFailure = { error -> status.text = error.message ?: "बुकिंग लोड नहीं हो सकीं।" }
                )
            }
        }

        previousPage.setOnClickListener {
            if (currentPage > 1) {
                currentPage--
                loadCustomerBookings()
            }
        }
        nextPage.setOnClickListener {
            if (nextPage.isEnabled) {
                currentPage++
                loadCustomerBookings()
            }
        }
        loadCustomerBookings()
    }

    private fun showSellerParcelsScreen() {
        val scroll = ScrollView(this).apply {
            setBackgroundColor(backgroundColor)
            isFillViewport = true
        }
        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(22), dp(20), dp(30))
        }
        scroll.addView(page)
        addHeader(page, "My Parcel Bookings")
        val status = makeText("आपकी बुकिंग लोड हो रही हैं...", 14, muted, false).apply {
            setPadding(0, dp(16), 0, dp(8))
        }
        page.addView(status)
        val parcelList = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        page.addView(parcelList, itemParams())
        val pageSize = 20
        var currentPage = 1
        var totalPages = 1
        val pageInfo = makeText("", 13, muted, false)
        val previous = Button(this).apply { text = "पिछला पेज"; isEnabled = false }
        val next = Button(this).apply { text = "अगला पेज"; isEnabled = false }
        val controls = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            addView(previous, LinearLayout.LayoutParams(0, dp(48), 1f).apply { marginEnd = dp(5) })
            addView(next, LinearLayout.LayoutParams(0, dp(48), 1f).apply { marginStart = dp(5) })
        }
        page.addView(controls, itemParams())
        page.addView(pageInfo, itemParams())
        val refresh = Button(this).apply { text = "बुकिंग Refresh करें" }
        page.addView(refresh, itemParams())
        val back = Button(this).apply {
            text = "मुख्य पेज पर वापस जाएँ"
            setTextColor(white)
            backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
            setOnClickListener { showHome() }
        }
        page.addView(back, itemParams())
        setContentView(scroll)

        fun loadBookings() {
            parcelList.removeAllViews()
            status.text = "बुकिंग पेज $currentPage लोड हो रहा है..."
            previous.isEnabled = false
            next.isEnabled = false
            pageInfo.text = ""
            ApiClient.request("parcels?limit=$pageSize&page=$currentPage", accessToken = accessToken) { result ->
                result.fold(
                    onSuccess = { response ->
                        val parcels = response.optJSONArray("parcels")
                        val pagination = response.optJSONObject("pagination")
                        val total = pagination?.optInt("total", parcels?.length() ?: 0) ?: (parcels?.length() ?: 0)
                        totalPages = pagination?.optInt("totalPages", if (total == 0) 1 else ((total + pageSize - 1) / pageSize)) ?: if (total == 0) 1 else ((total + pageSize - 1) / pageSize)
                        if (parcels == null || parcels.length() == 0) {
                            status.text = if (currentPage == 1) "अभी आपके Seller खाते से कोई पार्सल बुक नहीं हुआ है।" else "इस पेज पर कोई बुकिंग नहीं मिली।"
                        } else {
                            val first = (currentPage - 1) * pageSize + 1
                            val last = first + parcels.length() - 1
                            status.text = "कुल बुकिंग: $total"
                            pageInfo.text = "दिखाए जा रहे हैं: $first–$last / $total  |  पेज $currentPage / $totalPages"
                            for (i in 0 until parcels.length()) {
                                val parcel = parcels.optJSONObject(i) ?: continue
                                val card = LinearLayout(this).apply {
                                    orientation = LinearLayout.VERTICAL
                                    setPadding(dp(14), dp(14), dp(14), dp(14))
                                    background = rounded(white, 12)
                                    elevation = dp(1).toFloat()
                                }
                                card.addView(makeText(parcel.optString("tracking_id"), 16, navy, true))
                                card.addView(makeText(
                                    "स्थिति: ${parcel.optString("status")}\nप्राप्तकर्ता: ${parcel.optString("receiver_name")}\nवजन: ${parcel.optDouble("weight_kg", 0.0)} kg",
                                    14, muted, false
                                ).apply { setPadding(0, dp(7), 0, dp(4)) })
                                val trackingId = parcel.optString("tracking_id")
                                val secureShare = Button(this).apply {
                                    text = "सुरक्षित Tracking Token बनाएँ / साझा करें"
                                    setOnClickListener {
                                        isEnabled = false
                                        ApiClient.request(
                                            "parcels/$trackingId/tracking-token",
                                            method = "POST",
                                            accessToken = accessToken
                                        ) { tokenResult ->
                                            isEnabled = true
                                            tokenResult.fold(
                                                onSuccess = { tokenResponse ->
                                                    val secureToken = tokenResponse.optString("publicTrackingToken")
                                                    if (!secureToken.matches(Regex("^[A-Za-z0-9_-]{43}$"))) {
                                                        android.widget.Toast.makeText(this@MainActivity, "सुरक्षित Tracking Token नहीं मिला।", android.widget.Toast.LENGTH_LONG).show()
                                                    } else {
                                                        val shareText = "NAJAKAT EXPRESS सुरक्षित पार्सल Tracking\nTracking ID: $trackingId\nसुरक्षित Tracking Token: $secureToken\n\nइस जानकारी को केवल सही प्राप्तकर्ता के साथ साझा करें। Token किसी और को मिलने पर वह पार्सल की सीमित Tracking स्थिति देख सकता है।"
                                                        val sendIntent = android.content.Intent(android.content.Intent.ACTION_SEND).apply {
                                                            type = "text/plain"
                                                            putExtra(android.content.Intent.EXTRA_TEXT, shareText)
                                                        }
                                                        startActivity(android.content.Intent.createChooser(sendIntent, "सुरक्षित Tracking साझा करें"))
                                                    }
                                                },
                                                onFailure = { error ->
                                                    android.widget.Toast.makeText(this@MainActivity, error.message ?: "सुरक्षित Tracking Token नहीं बन सका।", android.widget.Toast.LENGTH_LONG).show()
                                                }
                                            )
                                        }
                                    }
                                }
                                card.addView(secureShare, itemParams())
                                val secureTrack = Button(this).apply {
                                    text = "Tracking Token दर्ज करें"
                                    setOnClickListener { showTrackingPage() }
                                }
                                card.addView(secureTrack, itemParams())
                                parcelList.addView(card, itemParams())
                            }
                        }
                        previous.isEnabled = currentPage > 1
                        next.isEnabled = currentPage < totalPages && parcels != null && parcels.length() > 0
                    },
                    onFailure = { error -> status.text = error.message ?: "बुकिंग लोड नहीं हो सकीं।" }
                )
            }
        }
        previous.setOnClickListener { if (currentPage > 1) { currentPage--; loadBookings() } }
        next.setOnClickListener { if (currentPage < totalPages) { currentPage++; loadBookings() } }
        refresh.setOnClickListener { currentPage = 1; loadBookings() }
        if (accessToken.isNullOrBlank()) status.text = "पहले Owner-approved Seller लॉगिन करें।" else loadBookings()
    }


    private fun showSellerCatalogOrdersScreen() {
        if (BuildConfig.APP_ROLE != "seller") { showHome(); return }
        val scroll = ScrollView(this).apply { setBackgroundColor(backgroundColor); isFillViewport = true }
        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(22), dp(20), dp(30))
        }
        scroll.addView(page)
        addHeader(page, "Online Order Management")
        addContextualHelp(page, "Seller ऑनलाइन ऑर्डर", "नया ऑर्डर पहले स्वीकार करें या कारण लिखकर रद्द करें। स्वीकार किए गए ऑर्डर की पैकिंग शुरू करें। पैकिंग और सामान जाँच पूरी होने पर ही Ready for Pickup दबाएँ। Pickup पता Owner से मंजूर होना जरूरी है।")
        page.addView(makeText(
            "यह स्क्रीन केवल Catalog के ऑनलाइन ऑर्डर दिखाती है। Parcel booking, payment, stock या payout यहाँ से नहीं बदलते। हर कार्रवाई सर्वर पर जाँची और दर्ज की जाती है।",
            14, muted, false
        ).apply { setPadding(0, dp(8), 0, dp(10)) })
        val status = makeText("ऑर्डर लोड हो रहे हैं...", 14, muted, false)
        page.addView(status)
        val records = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        page.addView(records, itemParams())
        val refresh = Button(this).apply {
            text = "ऑर्डर Refresh करें"
            isAllCaps = false
        }
        page.addView(refresh, itemParams())
        page.addView(Button(this).apply {
            text = "मुख्य पेज पर वापस जाएँ"
            isAllCaps = false
            setOnClickListener { showHome() }
        }, itemParams())
        setContentView(scroll)

        val token = accessToken
        if (token.isNullOrBlank() || !ApiClient.isConfigured()) {
            status.text = "Seller लॉगिन और HTTPS Backend जरूरी है।"
            return
        }

        fun loadOrders() {
            records.removeAllViews()
            status.text = "ऑर्डर लोड हो रहे हैं..."
            ApiClient.request("seller/orders?limit=50&offset=0", accessToken = token) { result ->
                result.fold(
                    onSuccess = { response ->
                        records.removeAllViews()
                        val orders = response.optJSONArray("orders")
                        val total = response.optJSONObject("pagination")?.optInt("total", orders?.length() ?: 0)
                            ?: (orders?.length() ?: 0)
                        status.text = "कुल ऑनलाइन Seller ऑर्डर: $total"
                        if (orders == null || orders.length() == 0) {
                            status.text = "अभी आपके खाते में कोई Catalog ऑर्डर नहीं है।"
                            return@fold
                        }
                        for (i in 0 until orders.length()) {
                            val order = orders.optJSONObject(i) ?: continue
                            val orderId = order.optInt("id")
                            val orderNumber = order.optString("orderNumber", "ऑर्डर #$orderId")
                            val state = order.optString("fulfilmentStatus", "UNKNOWN")
                            val customer = order.optJSONObject("customer")
                            val items = order.optJSONArray("items")
                            val itemLines = buildString {
                                if (items != null) for (j in 0 until items.length()) {
                                    val item = items.optJSONObject(j) ?: continue
                                    append("• ")
                                    append(item.optString("productName", item.optString("name", "सामान")))
                                    append(" × ")
                                    append(item.optInt("quantity", 1))
                                    append("\n")
                                }
                            }.ifBlank { "आइटम विवरण उपलब्ध नहीं" }
                            val card = LinearLayout(this@MainActivity).apply {
                                orientation = LinearLayout.VERTICAL
                                setPadding(dp(14), dp(14), dp(14), dp(14))
                                background = rounded(white, 12)
                                elevation = dp(1).toFloat()
                            }
                            card.addView(makeText(orderNumber, 16, navy, true))
                            card.addView(makeText(
                                "स्थिति: $state\nग्राहक: ${customer?.optString("name").orEmpty()}\nमोबाइल: ${customer?.optString("phone").orEmpty()}\nपता: ${customer?.optString("address").orEmpty()}, ${customer?.optString("locality").orEmpty()} - ${customer?.optString("pincode").orEmpty()}\nभुगतान: ${order.optString("paymentMethod")} / ${order.optString("paymentStatus")}\nसामान:\n$itemLines",
                                14, muted, false
                            ).apply { setPadding(0, dp(8), 0, dp(8)) })

                            fun addTransitionButton(label: String, nextState: String, expectedState: String) {
                                var pendingKey: String? = null
                                var pendingNote: String? = null
                                card.addView(Button(this@MainActivity).apply {
                                    text = label
                                    isAllCaps = false
                                    setOnClickListener {
                                        val noteInput = EditText(this@MainActivity).apply {
                                            hint = "कार्रवाई का कारण (कम से कम 5 अक्षर)"
                                            minLines = 2
                                            setPadding(dp(12), dp(8), dp(12), dp(8))
                                        }
                                        val dialog = AlertDialog.Builder(this@MainActivity)
                                            .setTitle(label)
                                            .setMessage("सही ऑर्डर और सामान जाँचकर ही आगे बढ़ें।")
                                            .setView(noteInput)
                                            .setNegativeButton("वापस", null)
                                            .setPositiveButton("पुष्टि करें", null)
                                            .create()
                                        dialog.setOnShowListener {
                                            dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                                                val note = noteInput.text.toString().trim()
                                                if (note.length < 5) {
                                                    noteInput.error = "कम से कम 5 अक्षर लिखें"
                                                    return@setOnClickListener
                                                }
                                                if (pendingKey == null) {
                                                    pendingKey = java.util.UUID.randomUUID().toString()
                                                    pendingNote = note
                                                }
                                                isEnabled = false
                                                status.text = "ऑर्डर की स्थिति सुरक्षित की जा रही है..."
                                                val body = JSONObject()
                                                    .put("expectedStatus", expectedState)
                                                    .put("status", nextState)
                                                    .put("note", pendingNote ?: note)
                                                ApiClient.request(
                                                    "seller/orders/$orderId/fulfilment",
                                                    method = "PATCH",
                                                    accessToken = token,
                                                    body = body,
                                                    headers = mapOf("Idempotency-Key" to pendingKey!!)
                                                ) { updateResult ->
                                                    updateResult.fold(
                                                        onSuccess = { updated ->
                                                            pendingKey = null
                                                            pendingNote = null
                                                            status.text = updated.optString("message", "ऑर्डर अपडेट हो गया।")
                                                            dialog.dismiss()
                                                            loadOrders()
                                                        },
                                                        onFailure = { error ->
                                                            isEnabled = true
                                                            status.text = error.message ?: "ऑर्डर अपडेट नहीं हुआ। दोबारा कोशिश करें।"
                                                        }
                                                    )
                                                }
                                            }
                                        }
                                        dialog.show()
                                    }
                                }, itemParams())
                            }

                            when (state) {
                                "AWAITING_CONFIRMATION" -> {
                                    addTransitionButton("ऑर्डर स्वीकार करें", "ACCEPTED", state)
                                    addTransitionButton("ऑर्डर रद्द करें", "CANCELLED", state)
                                }
                                "ACCEPTED" -> addTransitionButton("पैकिंग शुरू करें", "PACKING", state)
                                "PACKING" -> addTransitionButton("Pickup के लिए तैयार", "READY_FOR_PICKUP", state)
                                "READY_FOR_PICKUP" -> card.addView(makeText(
                                    "ऑर्डर Seller की तरफ से तैयार है। आगे Pickup/Hub प्रक्रिया का इंतजार करें।",
                                    13, muted, false
                                ))
                                "CANCELLED" -> card.addView(makeText("यह ऑर्डर रद्द है।", 13, muted, false))
                            }
                            records.addView(card, itemParams())
                        }
                    },
                    onFailure = { error ->
                        status.text = error.message ?: "ऑर्डर लोड नहीं हो सके।"
                    }
                )
            }
        }
        refresh.setOnClickListener { loadOrders() }
        loadOrders()
    }

    private fun showSellerPaymentsScreen() {
        val scroll = ScrollView(this).apply {
            setBackgroundColor(backgroundColor)
            isFillViewport = true
        }
        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(22), dp(20), dp(30))
        }
        scroll.addView(page)
        addHeader(page, "Seller Payments")
        addContextualHelp(page, "Seller भुगतान हिसाब", "यहाँ केवल सर्वर के ledger में दर्ज सत्यापित कमाई दिखाई जाती है। लंबित, मंजूर और भुगतान हो चुके रिकॉर्ड अलग-अलग देखें। मंजूरी का अर्थ बैंक से पैसा भेजना नहीं है; भुगतान मिलने की पुष्टि अपने बैंक या UPI रिकॉर्ड से करें।")
        val status = makeText("आपका भुगतान हिसाब लोड हो रहा है...", 14, muted, false).apply {
            setPadding(0, dp(14), 0, dp(12))
        }
        page.addView(status)
        val content = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        page.addView(content, itemParams())
        setContentView(scroll)

        fun money(paise: Long): String = String.format("₹%.2f", paise / 100.0)
        fun addMetric(label: String, value: String) {
            val card = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(dp(14), dp(12), dp(14), dp(12))
                background = rounded(white, 12)
                elevation = dp(1).toFloat()
            }
            card.addView(makeText(label, 13, muted, false))
            card.addView(makeText(value, 20, navy, true).apply {
                setPadding(0, dp(5), 0, 0)
            })
            content.addView(card, itemParams())
        }

        var selectedStatus = "ALL"
        var selectedOffset = 0
        fun render(response: JSONObject, loadPage: (String, Int) -> Unit) {
            val totals = response.optJSONObject("totals") ?: JSONObject()
            val entries = response.optJSONArray("entries")
            val pagination = response.optJSONObject("pagination")
            content.removeAllViews()
            addMetric("लंबित Seller कमाई", money(totals.optLong("pendingPaise")))
            addMetric("मंजूर भुगतान", money(totals.optLong("approvedPaise")))
            addMetric("भुगतान हो चुका", money(totals.optLong("paidPaise")))
            content.addView(makeText("कमाई का रिकॉर्ड", 17, navy, true).apply {
                setPadding(0, dp(16), 0, dp(8))
            })
            if (entries == null || entries.length() == 0) {
                content.addView(makeText(
                    "अभी आपके खाते में कोई सत्यापित Seller कमाई दर्ज नहीं है। कमाई की रकम अपने-आप अनुमान से नहीं जोड़ी जाएगी।",
                    14, muted, false
                ))
            }
            for (index in 0 until entries.length()) {
                val entry = entries.optJSONObject(index) ?: continue
                val tracking = entry.optString("tracking_id").ifBlank { "Parcel ledger entry" }
                val state = when (entry.optString("status")) {
                    "PENDING" -> "लंबित"
                    "APPROVED" -> "भुगतान मंजूर"
                    "PAID" -> "भुगतान हो चुका"
                    "REVERSED" -> "वापस समायोजित"
                    else -> entry.optString("status")
                }
                val card = LinearLayout(this).apply {
                    orientation = LinearLayout.VERTICAL
                    setPadding(dp(14), dp(12), dp(14), dp(12))
                    background = rounded(white, 12)
                    elevation = dp(1).toFloat()
                }
                card.addView(makeText(tracking, 15, navy, true))
                card.addView(makeText(
                    "रकम: ${money(entry.optLong("amount_paise"))}\nस्थिति: $state\nनोट: ${entry.optString("reference_note", "—")}",
                    14, muted, false
                ).apply { setPadding(0, dp(6), 0, 0) })
                content.addView(card, itemParams())
            }
            val total = pagination?.optInt("total", entries?.length() ?: 0) ?: (entries?.length() ?: 0)
            val hasMore = pagination?.optBoolean("hasMore", false) ?: false
            content.addView(makeText(
                "रिकॉर्ड ${if (total == 0) 0 else selectedOffset + 1}–${selectedOffset + (entries?.length() ?: 0)} / $total",
                13, muted, false
            ).apply { setPadding(0, dp(12), 0, dp(6)) })
            val pageControls = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER
            }
            if (selectedOffset > 0) {
                pageControls.addView(Button(this).apply {
                    text = "पिछले रिकॉर्ड"
                    setOnClickListener { loadPage(selectedStatus, (selectedOffset - 50).coerceAtLeast(0)) }
                }, LinearLayout.LayoutParams(0, dp(48), 1f))
            }
            if (hasMore) {
                pageControls.addView(Button(this).apply {
                    text = "अगले रिकॉर्ड"
                    setOnClickListener { loadPage(selectedStatus, selectedOffset + 50) }
                }, LinearLayout.LayoutParams(0, dp(48), 1f))
            }
            if (pageControls.childCount > 0) content.addView(pageControls, itemParams())
        }

        fun loadLedger(filter: String = selectedStatus, offset: Int = 0) {
            selectedStatus = filter
            selectedOffset = offset
            val query = "?limit=50&offset=$offset" + if (filter == "ALL") "" else "&status=$filter"
            val filterLabel = when (filter) {
                "PENDING" -> "लंबित"
                "APPROVED" -> "मंजूर"
                "PAID" -> "भुगतान हो चुका"
                else -> "सभी"
            }
            status.text = "$filterLabel कमाई का हिसाब लोड हो रहा है..."
            ApiClient.request("parcels/seller-payments$query", accessToken = accessToken) { result ->
                result.fold(
                    onSuccess = { response ->
                        status.text = "आपके Seller खाते का रिकॉर्ड"
                        render(response) { filter, offset -> loadLedger(filter, offset) }
                    },
                    onFailure = { error ->
                        status.text = error.message ?: "भुगतान हिसाब लोड नहीं हुआ।"
                    }
                )
            }
        }
        val refresh = Button(this).apply {
            text = "कमाई फ़िल्टर / Refresh"
            setOnClickListener {
                val labels = arrayOf("सभी रिकॉर्ड", "लंबित", "मंजूर", "भुगतान हो चुका")
                val values = arrayOf("ALL", "PENDING", "APPROVED", "PAID")
                android.app.AlertDialog.Builder(this@MainActivity)
                    .setTitle("कमाई की स्थिति चुनें")
                    .setItems(labels) { _, which -> loadLedger(values[which]) }
                    .setNegativeButton("बंद करें", null)
                    .show()
            }
        }
        page.addView(refresh, itemParams())
        val back = Button(this).apply {
            text = "मुख्य पेज पर वापस जाएँ"
            setTextColor(white)
            backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
            setOnClickListener { showHome() }
        }
        page.addView(back, itemParams())

        if (accessToken.isNullOrBlank()) {
            status.text = "पहले Owner-approved Seller लॉगिन करें।"
        } else {
            loadLedger()
        }
    }

    private fun showDeliveryEarningsScreen() {
        val scroll = ScrollView(this).apply {
            setBackgroundColor(backgroundColor)
            isFillViewport = true
        }
        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(22), dp(20), dp(30))
        }
        scroll.addView(page)
        addHeader(page, "Delivery Partner Earnings")
        addContextualHelp(page, "Delivery Partner कमाई", "हर Tracking ID और रकम जाँचें। लंबित, मंजूर और भुगतान हो चुके रिकॉर्ड अलग-अलग देखें। किसी रकम को प्राप्त मानने से पहले अपने बैंक या UPI रिकॉर्ड से मिलान करें। गलती हो तो Support में Tracking ID सहित शिकायत भेजें।")
        val status = makeText("आपका भुगतान हिसाब लोड हो रहा है...", 14, muted, false).apply {
            setPadding(0, dp(14), 0, dp(12))
        }
        page.addView(status)
        setContentView(scroll)

        fun money(paise: Long): String = String.format("₹%.2f", paise / 100.0)
        fun addMetric(label: String, value: String) {
            val card = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(dp(14), dp(12), dp(14), dp(12))
                background = rounded(white, 12)
                elevation = dp(1).toFloat()
            }
            card.addView(makeText(label, 13, muted, false))
            card.addView(makeText(value, 20, navy, true).apply {
                setPadding(0, dp(5), 0, 0)
            })
            page.addView(card, itemParams())
        }

        var selectedStatus = "ALL"
        var selectedOffset = 0
        fun render(response: JSONObject, loadPage: (String, Int) -> Unit) {
            val totals = response.optJSONObject("totals") ?: JSONObject()
            val entries = response.optJSONArray("entries")
            val pagination = response.optJSONObject("pagination")
            page.removeViews(5, (page.childCount - 5).coerceAtLeast(0))
            addMetric("लंबित Delivery कमाई", money(totals.optLong("pendingPaise")))
            addMetric("मंजूर भुगतान", money(totals.optLong("approvedPaise")))
            addMetric("भुगतान हो चुका", money(totals.optLong("paidPaise")))
            page.addView(makeText("कमाई का रिकॉर्ड", 17, navy, true).apply {
                setPadding(0, dp(16), 0, dp(8))
            })
            if (entries == null || entries.length() == 0) {
                page.addView(makeText(
                    "अभी आपके खाते में कोई सत्यापित Delivery Partner कमाई दर्ज नहीं है। कमाई की रकम अपने-आप अनुमान से नहीं जोड़ी जाएगी।",
                    14, muted, false
                ))
            }
            for (index in 0 until entries.length()) {
                val entry = entries.optJSONObject(index) ?: continue
                val tracking = entry.optString("tracking_id").ifBlank { "Parcel ledger entry" }
                val state = when (entry.optString("status")) {
                    "PENDING" -> "लंबित"
                    "APPROVED" -> "भुगतान मंजूर"
                    "PAID" -> "भुगतान हो चुका"
                    "REVERSED" -> "वापस समायोजित"
                    else -> entry.optString("status")
                }
                val card = LinearLayout(this).apply {
                    orientation = LinearLayout.VERTICAL
                    setPadding(dp(14), dp(12), dp(14), dp(12))
                    background = rounded(white, 12)
                    elevation = dp(1).toFloat()
                }
                card.addView(makeText(tracking, 15, navy, true))
                card.addView(makeText(
                    "रकम: ${money(entry.optLong("amount_paise"))}\nस्थिति: $state\nनोट: ${entry.optString("reference_note", "—")}",
                    14, muted, false
                ).apply { setPadding(0, dp(6), 0, 0) })
                page.addView(card, itemParams())
            }
            val total = pagination?.optInt("total", entries?.length() ?: 0) ?: (entries?.length() ?: 0)
            val hasMore = pagination?.optBoolean("hasMore", false) ?: false
            page.addView(makeText(
                "रिकॉर्ड ${if (total == 0) 0 else selectedOffset + 1}–${selectedOffset + (entries?.length() ?: 0)} / $total",
                13, muted, false
            ).apply { setPadding(0, dp(12), 0, dp(6)) })
            val pageControls = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER
            }
            if (selectedOffset > 0) {
                pageControls.addView(Button(this).apply {
                    text = "पिछले रिकॉर्ड"
                    setOnClickListener { loadPage(selectedStatus, (selectedOffset - 50).coerceAtLeast(0)) }
                }, LinearLayout.LayoutParams(0, dp(48), 1f))
            }
            if (hasMore) {
                pageControls.addView(Button(this).apply {
                    text = "अगले रिकॉर्ड"
                    setOnClickListener { loadPage(selectedStatus, selectedOffset + 50) }
                }, LinearLayout.LayoutParams(0, dp(48), 1f))
            }
            if (pageControls.childCount > 0) page.addView(pageControls, itemParams())
        }

        fun loadLedger(filter: String = selectedStatus, offset: Int = 0) {
            selectedStatus = filter
            selectedOffset = offset
            val query = "?limit=50&offset=$offset" + if (filter == "ALL") "" else "&status=$filter"
            val filterLabel = when (filter) {
                "PENDING" -> "लंबित"
                "APPROVED" -> "मंजूर"
                "PAID" -> "भुगतान हो चुका"
                else -> "सभी"
            }
            status.text = "$filterLabel कमाई का हिसाब लोड हो रहा है..."
            ApiClient.request("parcels/delivery-earnings$query", accessToken = accessToken) { result ->
                result.fold(
                    onSuccess = { response ->
                        status.text = "आपके Delivery Partner खाते का रिकॉर्ड"
                        render(response) { filter, offset -> loadLedger(filter, offset) }
                    },
                    onFailure = { error ->
                        status.text = error.message ?: "भुगतान हिसाब लोड नहीं हुआ।"
                    }
                )
            }
        }
        val refresh = Button(this).apply {
            text = "कमाई फ़िल्टर / Refresh"
            setOnClickListener {
                val labels = arrayOf("सभी रिकॉर्ड", "लंबित", "मंजूर", "भुगतान हो चुका")
                val values = arrayOf("ALL", "PENDING", "APPROVED", "PAID")
                android.app.AlertDialog.Builder(this@MainActivity)
                    .setTitle("कमाई की स्थिति चुनें")
                    .setItems(labels) { _, which -> loadLedger(values[which]) }
                    .setNegativeButton("बंद करें", null)
                    .show()
            }
        }
        page.addView(refresh, itemParams())
        val back = Button(this).apply {
            text = "मुख्य पेज पर वापस जाएँ"
            setTextColor(white)
            backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
            setOnClickListener { showHome() }
        }
        page.addView(back, itemParams())

        if (accessToken.isNullOrBlank()) {
            status.text = "पहले Owner-approved Delivery Partner लॉगिन करें।"
        } else {
            loadLedger()
        }
    }

    private fun showDeliveryTasks(statusFilter: Set<String>? = null) {
        val scroll = ScrollView(this).apply {
            setBackgroundColor(backgroundColor)
            isFillViewport = true
        }
        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(22), dp(20), dp(30))
        }
        scroll.addView(page)
        addHeader(page, when (statusFilter) {
            setOf("PICKUP_ASSIGNED") -> "Pickup Verification"
            setOf("PICKED_UP", "HUB_RECEIVED") -> "Hub Scanning"
            setOf("OUT_FOR_DELIVERY") -> "Delivery Verification"
            setOf("DELIVERED") -> "Delivery History"
            else -> "My Delivery Tasks"
        })
        addContextualHelp(
            page,
            "Delivery Partner के लिए सहायता",
            "केवल आपको सौंपे गए पार्सल का काम करें। Pickup पर Tracking ID और पैकेज की हालत मिलाएँ। हब स्कैन में सही वजन और पैकेज स्थिति दर्ज करें। ग्राहक को पार्सल देते समय ऐप के सत्यापन चरण पूरे करें। OTP किसी से चैट या फोन पर साझा न करें।"
        )
        val statusView = makeText("आपके पार्सल लोड हो रहे हैं...", 14, muted, false).apply {
            setPadding(0, dp(16), 0, dp(12))
        }
        page.addView(statusView)
        val back = Button(this).apply {
            text = "मुख्य पेज पर वापस जाएँ"
            setTextColor(white)
            backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
            setOnClickListener { showHome() }
        }
        page.addView(back, itemParams())
        val refresh = Button(this).apply {
            text = "पार्सल की सूची Refresh करें"
            setTextColor(navy)
            backgroundTintList = android.content.res.ColorStateList.valueOf(gold)
        }
        page.addView(refresh, itemParams())
        val scanParcelButton = Button(this).apply {
            text = "QR / Barcode से पार्सल खोजें"
            setTextColor(white)
            backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
            setOnClickListener {
                if (accessToken.isNullOrBlank()) {
                    showMessage("पहले Delivery Partner लॉगिन करें।")
                    return@setOnClickListener
                }
                val options = GmsBarcodeScannerOptions.Builder()
                    .setBarcodeFormats(
                        Barcode.FORMAT_QR_CODE,
                        Barcode.FORMAT_CODE_128,
                        Barcode.FORMAT_CODE_39,
                        Barcode.FORMAT_EAN_13,
                        Barcode.FORMAT_EAN_8,
                        Barcode.FORMAT_UPC_A,
                        Barcode.FORMAT_UPC_E
                    )
                    .enableAutoZoom()
                    .build()
                GmsBarcodeScanning.getClient(this@MainActivity, options)
                    .startScan()
                    .addOnSuccessListener { barcode ->
                        val trackingId = barcode.rawValue?.trim()?.uppercase().orEmpty()
                        if (!trackingId.matches(Regex("^NRK-\\d{4}-\\d{6}$"))) {
                            showMessage("स्कैन में मान्य NAJAKAT EXPRESS Tracking ID नहीं मिली।")
                            return@addOnSuccessListener
                        }
                        ApiClient.request("parcels/$trackingId", accessToken = accessToken) { result ->
                            result.fold(
                                onSuccess = { response ->
                                    val parcel = response.optJSONObject("parcel")
                                    if (parcel == null || parcel.optString("tracking_id") != trackingId) {
                                        showMessage("यह पार्सल आपके Delivery Partner खाते के लिए उपलब्ध नहीं है।")
                                    } else {
                                        val current = parcel.optString("status")
                                        AlertDialog.Builder(this@MainActivity)
                                            .setTitle("पार्सल स्कैन सफल")
                                            .setMessage("Tracking ID: $trackingId\\nमौजूदा स्थिति: $current\\n\\nअगली कार्रवाई इसी पार्सल की स्थिति के अनुसार नीचे सूची में उपलब्ध होगी।")
                                            .setPositiveButton("सूची Refresh करें") { _, _ -> refresh.performClick() }
                                            .setNegativeButton("बंद करें", null)
                                            .show()
                                    }
                                },
                                onFailure = { error ->
                                    showMessage(error.message ?: "यह पार्सल आपके खाते में नहीं मिला।")
                                }
                            )
                        }
                    }
                    .addOnCanceledListener { }
                    .addOnFailureListener { error ->
                        showMessage(error.message ?: "QR / Barcode स्कैनर शुरू नहीं हो सका।")
                    }
            }
        }
        page.addView(scanParcelButton, itemParams())
        var currentPage = 1
        var totalPages = 1
        val paginationStatus = makeText("पेज 1 / 1", 13, muted, false).apply {
            setPadding(0, dp(8), 0, dp(4))
        }
        page.addView(paginationStatus)
        val paginationControls = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
        }
        val previousPage = Button(this).apply {
            text = "पिछला पेज"
            isEnabled = false
        }
        val nextPage = Button(this).apply {
            text = "अगला पेज"
            isEnabled = false
        }
        paginationControls.addView(previousPage, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
        paginationControls.addView(nextPage, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
        page.addView(paginationControls, itemParams())
        val taskList = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        page.addView(taskList)
        setContentView(scroll)

        fun loadTasks() {
            refresh.isEnabled = false
            statusView.text = "आपके पार्सल लोड हो रहे हैं..."
            ApiClient.request("parcels?limit=100&page=$currentPage", accessToken = accessToken) { result ->
                refresh.isEnabled = true
                taskList.removeAllViews()
                result.fold(
                    onSuccess = { response ->
                        val parcels = response.optJSONArray("parcels")
                        val pagination = response.optJSONObject("pagination")
                        totalPages = (pagination?.optInt("totalPages", 1) ?: 1).coerceAtLeast(1)
                        paginationStatus.text = "पेज $currentPage / $totalPages"
                        previousPage.isEnabled = currentPage > 1
                        nextPage.isEnabled = currentPage < totalPages
                        if (parcels == null || parcels.length() == 0) {
                            statusView.text = if ((pagination?.optInt("total") ?: 0) == 0)
                                "अभी आपको कोई पार्सल नहीं सौंपा गया है।"
                            else "इस पेज पर कोई पार्सल नहीं है। पिछला पेज देखें।"
                        } else {
                            statusView.text = "कुल assigned पार्सल: ${pagination?.optInt("total", parcels.length()) ?: parcels.length()}"
                            for (i in 0 until parcels.length()) {
                                val parcel = parcels.optJSONObject(i) ?: continue
                                val tracking = parcel.optString("tracking_id")
                                val state = parcel.optString("status")
                                if (statusFilter != null && state !in statusFilter) continue
                                val weight = parcel.optDouble("weight_kg", 0.0)
                                val card = LinearLayout(this@MainActivity).apply {
                                    orientation = LinearLayout.VERTICAL
                                    setPadding(dp(14), dp(14), dp(14), dp(14))
                                    background = rounded(white, 12)
                                    elevation = dp(1).toFloat()
                                }
                                card.addView(makeText(tracking, 16, navy, true))
                                card.addView(makeText(
                                    "स्थिति: $state\nभेजने वाला: ${parcel.optString("sender_name")} (${parcel.optString("sender_phone")})\nPickup पता: ${parcel.optString("pickup_address")}\nप्राप्तकर्ता: ${parcel.optString("receiver_name")} (${parcel.optString("receiver_phone")})\nDelivery पता: ${parcel.optString("delivery_address")}\nसामान: ${parcel.optString("item_category")}\nवजन: $weight kg",
                                    14, muted, false
                                ).apply { setPadding(0, dp(7), 0, dp(10)) })

                                when (state) {
                                    "PICKUP_ASSIGNED" -> {
                                        val action = Button(this@MainActivity).apply {
                                            text = "पार्सल Pickup की पुष्टि करें"
                                            setOnClickListener {
                                                this.isEnabled = false
                                                ApiClient.request("parcels/$tracking/pickup-confirmation",
                                                    method = "POST", accessToken = accessToken,
                                                    body = JSONObject()) { r ->
                                                    r.fold(
                                                        onSuccess = { statusView.text = "Pickup की पुष्टि हो गई। अब हब पर स्कैन करें।"; loadTasks() },
                                                        onFailure = { e -> statusView.text = e.message ?: "Pickup पुष्टि नहीं हुई।"; this.isEnabled = true }
                                                    )
                                                }
                                            }
                                        }
                                        card.addView(action)
                                    }
                                    "PICKED_UP", "HUB_RECEIVED" -> {
                                        val hub = EditText(this@MainActivity).apply {
                                            hint = "हब का नाम"
                                            setText("NAJAKAT EXPRESS HUB")
                                            setPadding(dp(10), dp(8), dp(10), dp(8))
                                            background = rounded(backgroundColor, 8)
                                        }
                                        val actualWeight = EditText(this@MainActivity).apply {
                                            hint = "हब पर जाँचा गया वजन (kg)"
                                            setText(if (weight > 0) weight.toString() else "")
                                            inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL
                                            setPadding(dp(10), dp(8), dp(10), dp(8))
                                            background = rounded(backgroundColor, 8)
                                        }
                                        val condition = EditText(this@MainActivity).apply {
                                            hint = "स्थिति: GOOD / DAMAGED / REPACK_REQUIRED"
                                            setText("GOOD")
                                            isSingleLine = true
                                            setPadding(dp(10), dp(8), dp(10), dp(8))
                                            background = rounded(backgroundColor, 8)
                                        }
                                        card.addView(hub, itemParams())
                                        card.addView(actualWeight, itemParams())
                                        card.addView(condition, itemParams())
                                        val scanType = if (state == "PICKED_UP") "HUB_RECEIVED" else "HUB_DISPATCHED"
                                        val action = Button(this@MainActivity).apply {
                                            text = if (scanType == "HUB_RECEIVED") "हब पर प्राप्ति स्कैन करें" else "हब से Delivery के लिए भेजें"
                                            setOnClickListener {
                                                val kg = actualWeight.text.toString().toDoubleOrNull()
                                                val cond = condition.text.toString().trim().uppercase()
                                                if (hub.text.toString().trim().length < 2 || kg == null || kg <= 0 ||
                                                    cond !in setOf("GOOD", "DAMAGED", "REPACK_REQUIRED")) {
                                                    statusView.text = "हब का नाम, सही वजन और पैकेज की सही स्थिति भरें।"
                                                    return@setOnClickListener
                                                }
                                                this.isEnabled = false
                                                val body = JSONObject()
                                                    .put("scanType", scanType)
                                                    .put("hubName", hub.text.toString().trim())
                                                    .put("weightKg", kg)
                                                    .put("packageCondition", cond)
                                                ApiClient.request("parcels/$tracking/hub-scan",
                                                    method = "POST", accessToken = accessToken, body = body) { r ->
                                                    r.fold(
                                                        onSuccess = { statusView.text = "हब स्कैन सफल।"; loadTasks() },
                                                        onFailure = { e -> statusView.text = e.message ?: "हब स्कैन नहीं हुआ।"; this.isEnabled = true }
                                                    )
                                                }
                                            }
                                        }
                                        card.addView(action)
                                    }
                                    "OUT_FOR_DELIVERY" -> {
                                        val otp = EditText(this@MainActivity).apply {
                                            hint = "ग्राहक का 6 अंकों का OTP"
                                            inputType = InputType.TYPE_CLASS_NUMBER
                                            filters = arrayOf(InputFilter.LengthFilter(6))
                                            setPadding(dp(10), dp(8), dp(10), dp(8))
                                            background = rounded(backgroundColor, 8)
                                        }
                                        card.addView(otp, itemParams())
                                        val action = Button(this@MainActivity).apply {
                                            text = "OTP जाँचकर डिलीवरी पूरी करें"
                                            setOnClickListener {
                                                val code = otp.text.toString().trim()
                                                if (!code.matches(Regex("^\\d{6}$"))) {
                                                    statusView.text = "ग्राहक से सही 6 अंकों का OTP लें।"
                                                    return@setOnClickListener
                                                }
                                                this.isEnabled = false
                                                ApiClient.request("parcels/$tracking/delivery-confirmation",
                                                    method = "POST", accessToken = accessToken,
                                                    body = JSONObject().put("otp", code)) { r ->
                                                    r.fold(
                                                        onSuccess = { statusView.text = "OTP सही है। पार्सल Delivered दर्ज हुआ।"; loadTasks() },
                                                        onFailure = { e -> statusView.text = e.message ?: "OTP सत्यापन असफल।"; this.isEnabled = true }
                                                    )
                                                }
                                            }
                                        }
                                        card.addView(action)
                                    }
                                    else -> card.addView(makeText("इस स्थिति में अभी कोई कार्रवाई उपलब्ध नहीं है।", 13, muted, false))
                                }
                                taskList.addView(card, itemParams())
                            }
                        }
                    },
                    onFailure = { error -> statusView.text = error.message ?: "पार्सल लोड नहीं हो सके।" }
                )
            }
        }
        previousPage.setOnClickListener {
            if (currentPage > 1) {
                currentPage--
                loadTasks()
            }
        }
        nextPage.setOnClickListener {
            if (currentPage < totalPages) {
                currentPage++
                loadTasks()
            }
        }
        refresh.setOnClickListener {
            if (!accessToken.isNullOrBlank() && ApiClient.isConfigured()) loadTasks()
        }
        if (accessToken.isNullOrBlank()) {
            statusView.text = "Delivery Partner लॉगिन जरूरी है।"
            refresh.isEnabled = false
        } else if (!ApiClient.isConfigured()) {
            statusView.text = "Backend HTTPS सर्वर सेट होने के बाद Delivery Tasks चलेंगे।"
            refresh.isEnabled = false
        } else loadTasks()
    }


    private fun showOwnerPricingScreen() {
        val scroll = ScrollView(this).apply { setBackgroundColor(backgroundColor); isFillViewport = true }
        val page = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(20), dp(22), dp(20), dp(30)) }
        scroll.addView(page)
        addHeader(page, "Pricing & Commission Settings")
        page.addView(makeText("सभी रकम रुपये में भरें। ये दरें केवल कीमत का सुझाव बनाने के लिए हैं। ग्राहक को अंतिम कीमत Owner की मंजूरी के बाद ही जाएगी।", 14, muted, false).apply { setPadding(0, dp(14), 0, dp(12)) })
        fun field(label: String, hint: String): EditText {
            page.addView(makeText(label, 14, navy, true).apply { setPadding(0, dp(10), 0, dp(5)) })
            return EditText(this).apply {
                this.hint = hint
                inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL
                setPadding(dp(12), dp(10), dp(12), dp(10))
                background = rounded(white, 9)
                page.addView(this, itemParams())
            }
        }
        val base = field("बेस चार्ज (₹)", "जैसे 20")
        val km = field("प्रति किलोमीटर (₹)", "जैसे 5")
        val kg = field("प्रति किलो वजन (₹)", "जैसे 3")
        val handling = field("हैंडलिंग चार्ज (₹)", "जैसे 0")
        val packing = field("पैकिंग चार्ज (₹)", "जैसे 0")
        val commission = field("कंपनी कमीशन (%)", "जैसे 15")
        val status = makeText("Backend से दरें लोड हो रही हैं...", 14, muted, false).apply { setPadding(0, dp(12), 0, dp(12)) }
        page.addView(status)
        val save = Button(this).apply {
            text = "दरें सुरक्षित करें"
            setTextColor(white)
            backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
            setOnClickListener {
                fun paise(edit: EditText): Long? = edit.text.toString().trim().toDoubleOrNull()
                    ?.takeIf { it >= 0 && it <= 1000000 }?.let { kotlin.math.round(it * 100).toLong() }
                val baseP = paise(base); val kmP = paise(km); val kgP = paise(kg)
                val handlingP = paise(handling); val packingP = paise(packing)
                val percent = commission.text.toString().trim().toDoubleOrNull()
                if (baseP == null || kmP == null || kgP == null || handlingP == null || packingP == null ||
                    percent == null || percent < 0 || percent > 100) {
                    status.text = "सभी दरें सही भरें। कमीशन 0 से 100 प्रतिशत के बीच रखें।"
                    return@setOnClickListener
                }
                val body = JSONObject()
                    .put("baseFeePaise", baseP)
                    .put("perKmPaise", kmP)
                    .put("perKgPaise", kgP)
                    .put("handlingFeePaise", handlingP)
                    .put("packagingFeePaise", packingP)
                    .put("companyCommissionBps", kotlin.math.round(percent * 100).toInt())
                this.isEnabled = false
                status.text = "दरें सुरक्षित की जा रही हैं..."
                ApiClient.request("owner/pricing-tariff", method = "PUT", accessToken = accessToken, body = body) { result ->
                    this.isEnabled = true
                    status.text = result.fold(
                        onSuccess = { "दरें सफलतापूर्वक सुरक्षित हो गईं।" },
                        onFailure = { e -> e.message ?: "दरें सुरक्षित नहीं हुईं।" }
                    )
                }
            }
        }
        page.addView(save, itemParams())
        val back = Button(this).apply {
            text = "मुख्य पेज पर वापस जाएँ"
            setTextColor(white)
            backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
            setOnClickListener { showHome() }
        }
        page.addView(back, itemParams())
        setContentView(scroll)
        if (accessToken.isNullOrBlank() || !ApiClient.isConfigured()) {
            status.text = "Owner लॉगिन और Backend HTTPS सर्वर जरूरी है।"
            save.isEnabled = false
            return
        }
        ApiClient.request("owner/pricing-tariff", accessToken = accessToken) { result ->
            result.fold(
                onSuccess = { json ->
                    if (json.optBoolean("configured")) {
                        val t = json.optJSONObject("tariff")
                        if (t != null) {
                            base.setText((t.optDouble("baseFeePaise") / 100.0).toString())
                            km.setText((t.optDouble("perKmPaise") / 100.0).toString())
                            kg.setText((t.optDouble("perKgPaise") / 100.0).toString())
                            handling.setText((t.optDouble("handlingFeePaise") / 100.0).toString())
                            packing.setText((t.optDouble("packagingFeePaise") / 100.0).toString())
                            commission.setText((t.optDouble("companyCommissionBps") / 100.0).toString())
                            status.text = "मौजूदा दरें लोड हो गईं।"
                        }
                    } else status.text = "अभी दरें तय नहीं हैं। सभी दरें भरकर सुरक्षित करें।"
                },
                onFailure = { e -> status.text = e.message ?: "दरें लोड नहीं हुईं।" }
            )
        }
    }

    private fun createSecureTrackingQr(token: String): Bitmap {
        require(token.matches(Regex("^[A-Za-z0-9_-]{43}$"))) { "Invalid secure tracking token." }
        val matrix = QRCodeWriter().encode(token, BarcodeFormat.QR_CODE, 720, 720)
        val bitmap = Bitmap.createBitmap(720, 720, Bitmap.Config.ARGB_8888)
        for (x in 0 until 720) {
            for (y in 0 until 720) {
                bitmap.setPixel(x, y, if (matrix[x, y]) Color.BLACK else Color.WHITE)
            }
        }
        return bitmap
    }

    private fun showMessage(message: String) {
        AlertDialog.Builder(this)
            .setMessage(message)
            .setPositiveButton("ठीक है", null)
            .show()
    }

    private fun startOwnerHubQrScan(refresh: (() -> Unit)?) {
        if (BuildConfig.APP_ROLE != "owner" || accessToken.isNullOrBlank()) {
            showMessage("QR स्कैन केवल लॉगिन किए हुए Owner के लिए उपलब्ध है।")
            return
        }
        val options = GmsBarcodeScannerOptions.Builder()
            .setBarcodeFormats(Barcode.FORMAT_QR_CODE)
            .enableAutoZoom()
            .build()
        GmsBarcodeScanning.getClient(this, options)
            .startScan()
            .addOnSuccessListener { barcode ->
                val trackingId = barcode.rawValue?.trim().orEmpty()
                if (!trackingId.matches(Regex("^NRK-\\d{4}-\\d{6}$"))) {
                    showMessage("QR में मान्य NAJAKAT EXPRESS Tracking ID नहीं मिली।")
                    return@addOnSuccessListener
                }
                ApiClient.request("parcels/$trackingId", accessToken = accessToken) { result ->
                    result.fold(
                        onSuccess = { response ->
                            val parcel = response.optJSONObject("parcel")
                            if (parcel == null) {
                                showMessage("इस Tracking ID का पार्सल रिकॉर्ड नहीं मिला।")
                            } else {
                                val currentStatus = parcel.optString("status")
                                if (currentStatus !in setOf("PICKED_UP", "HUB_RECEIVED")) {
                                    showMessage("यह पार्सल Hub कार्रवाई के लिए उपलब्ध नहीं है। मौजूदा स्थिति: $currentStatus")
                                } else {
                                    showOwnerHubScanDialog(trackingId, currentStatus, refresh)
                                }
                            }
                        },
                        onFailure = { error -> showMessage(error.message ?: "पार्सल रिकॉर्ड नहीं खुला।") }
                    )
                }
            }
            .addOnCanceledListener { }
            .addOnFailureListener { error ->
                showMessage(error.message ?: "QR स्कैनर शुरू नहीं हो सका। Google Play services जाँचें।")
            }
    }

    private fun showOwnerHubScanDialog(
        trackingId: String,
        currentStatus: String,
        refresh: (() -> Unit)?
    ) {
        val weightInput = EditText(this).apply {
            hint = "वास्तविक वजन (kg)"
            inputType = android.text.InputType.TYPE_CLASS_NUMBER or android.text.InputType.TYPE_NUMBER_FLAG_DECIMAL
        }
        var condition = "GOOD"
        val conditionGroup = android.widget.RadioGroup(this).apply {
            orientation = android.widget.RadioGroup.VERTICAL
            listOf(
                "सही पैकेज (GOOD)" to "GOOD",
                "क्षतिग्रस्त (DAMAGED)" to "DAMAGED",
                "दोबारा पैक करना जरूरी (REPACK_REQUIRED)" to "REPACK_REQUIRED"
            ).forEach { (label, value) ->
                addView(android.widget.RadioButton(this@MainActivity).apply {
                    text = label
                    isChecked = value == "GOOD"
                    setOnCheckedChangeListener { _, checked -> if (checked) condition = value }
                })
            }
        }
        val layout = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(8), dp(20), dp(8))
            addView(makeText("पार्सल का वास्तविक वजन दर्ज करें।", 14, navy, true))
            addView(weightInput, itemParams())
            addView(makeText("पैकेज की स्थिति चुनें।", 14, navy, true))
            addView(conditionGroup, itemParams())
        }
        AlertDialog.Builder(this)
            .setTitle(if (currentStatus == "PICKED_UP") "हब पर पार्सल प्राप्ति" else "हब से पार्सल रवाना करें")
            .setView(layout)
            .setNegativeButton("रद्द करें", null)
            .setPositiveButton("रिकॉर्ड सेव करें") { _, _ ->
                val weight = weightInput.text.toString().trim().toDoubleOrNull()
                if (weight == null || weight <= 0 || weight > 1000) {
                    showMessage("वास्तविक वजन 0 से अधिक और 1000 kg तक दर्ज करें।")
                    return@setPositiveButton
                }
                val scanType = if (currentStatus == "PICKED_UP") "HUB_RECEIVED" else "HUB_DISPATCHED"
                if (scanType == "HUB_DISPATCHED" && condition != "GOOD") {
                    showMessage("क्षतिग्रस्त या दोबारा पैक होने वाले पार्सल को Delivery के लिए रवाना नहीं किया जा सकता।")
                    return@setPositiveButton
                }
                val body = JSONObject()
                    .put("scanType", scanType)
                    .put("hubName", "NAJAKAT EXPRESS HUB")
                    .put("weightKg", weight)
                    .put("packageCondition", condition)
                ApiClient.request(
                    "parcels/$trackingId/hub-scan",
                    method = "POST",
                    accessToken = accessToken,
                    body = body
                ) { result ->
                    result.fold(
                        onSuccess = {
                            showMessage(if (scanType == "HUB_RECEIVED") "हब पर प्राप्ति दर्ज हो गई।" else "पार्सल Delivery के लिए रवाना दर्ज हो गया।")
                            refresh?.invoke()
                        },
                        onFailure = { error ->
                            showMessage(error.message ?: "हब स्कैन सेव नहीं हुआ।")
                        }
                    )
                }
            }
            .show()
    }

    private fun showOwnerHubManagementScreen() {
        val scroll = ScrollView(this).apply { setBackgroundColor(backgroundColor); isFillViewport = true }
        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(22), dp(20), dp(30))
        }
        scroll.addView(page)
        addHeader(page, "Hub Management")
        addContextualHelp(
            page,
            "हब संचालन सहायता",
            "QR स्कैन से सही NRK Tracking ID खोलें। पार्सल की पहचान, वास्तविक वजन और पैकेज की स्थिति जाँचें। गलत, टूटा या संदिग्ध पैकेज हो तो उसे सामान्य dispatch में न भेजें; जाँच के लिए रोकें। स्कैन तभी सेव करें जब वास्तविक handover हुआ हो।"
        )
        var refreshHubLists: (() -> Unit)? = null
        val qrScanButton = Button(this).apply {
            text = "पार्सल QR कैमरा से स्कैन करें"
            setTextColor(white)
            backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
            setOnClickListener { startOwnerHubQrScan { refreshHubLists?.invoke() } }
        }
        page.addView(qrScanButton, itemParams())
        page.addView(makeText(
            "हब पर आए और हब से रवाना हुए पार्सल यहाँ अलग सूची में देखें। वास्तविक वजन और पैकेज की स्थिति दर्ज किए बिना स्कैन पूरा नहीं होगा।",
            14, muted, false
        ).apply { setPadding(0, dp(10), 0, dp(10)) })
        val status = makeText("हब के पार्सल लोड हो रहे हैं...", 14, muted, false)
        page.addView(status, itemParams())
        val list = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        page.addView(list, itemParams())
        val limitNote = makeText("", 12, muted, false)
        page.addView(limitNote, itemParams())
        var hubPage = 1
        val hubPageSize = 25
        var hubTotal = 0
        val hubNavigation = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = android.view.Gravity.CENTER_VERTICAL
        }
        val previousHubPage = Button(this).apply { text = "पिछला पेज"; isEnabled = false }
        val nextHubPage = Button(this).apply { text = "अगला पेज"; isEnabled = false }
        val hubPageLabel = makeText("", 12, muted, false)
        hubNavigation.addView(previousHubPage, LinearLayout.LayoutParams(0, dp(48), 1f))
        hubNavigation.addView(hubPageLabel, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
        hubNavigation.addView(nextHubPage, LinearLayout.LayoutParams(0, dp(48), 1f))
        page.addView(hubNavigation, itemParams())
        page.addView(makeText("Hub Scan History", 18, navy, true).apply { setPadding(0, dp(24), 0, dp(8)) })
        val historySearch = EditText(this).apply {
            hint = "Tracking ID या Hub का नाम खोजें"
            isSingleLine = true
            setTextSize(14f)
        }
        page.addView(historySearch, itemParams())
        val historyStatus = makeText("Hub Scan History लोड हो रही है...", 13, muted, false)
        page.addView(historyStatus, itemParams())
        val historyList = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        page.addView(historyList, itemParams())
        var historyOffset = 0
        var historyTotal = 0
        val historyPageSize = 25
        val historyNavigation = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = android.view.Gravity.CENTER_VERTICAL
        }
        val previousHistory = Button(this).apply { text = "पिछला पेज"; isEnabled = false }
        val nextHistory = Button(this).apply { text = "अगला पेज"; isEnabled = false }
        val historyPageLabel = makeText("", 12, muted, false)
        historyNavigation.addView(previousHistory, LinearLayout.LayoutParams(0, dp(48), 1f))
        historyNavigation.addView(historyPageLabel, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
        historyNavigation.addView(nextHistory, LinearLayout.LayoutParams(0, dp(48), 1f))
        page.addView(historyNavigation, itemParams())
        fun loadHubHistory(requestedOffset: Int = historyOffset) {
            historyList.removeAllViews()
            historyStatus.text = "Hub Scan History लोड हो रही है..."
            previousHistory.isEnabled = false
            nextHistory.isEnabled = false
            val query = android.net.Uri.encode(historySearch.text.toString().trim())
            val queryPart = if (query.isBlank()) "" else "&q=$query"
            ApiClient.request(
                "parcels/hub-scans?limit=$historyPageSize&offset=$requestedOffset$queryPart",
                accessToken = accessToken
            ) { result ->
                result.fold(
                    onSuccess = { response ->
                        val scans = response.optJSONArray("scans")
                        val pagination = response.optJSONObject("pagination")
                        historyOffset = pagination?.optInt("offset", requestedOffset) ?: requestedOffset
                        historyTotal = pagination?.optInt("total", scans?.length() ?: 0) ?: (scans?.length() ?: 0)
                        val count = scans?.length() ?: 0
                        if (count == 0) {
                            historyStatus.text = if (historyTotal == 0) "इस खोज में कोई Hub Scan रिकॉर्ड नहीं मिला।" else "इस पेज पर रिकॉर्ड नहीं हैं।"
                        } else {
                            historyStatus.text = "कुल $historyTotal रिकॉर्ड • इस पेज पर $count"
                            for (index in 0 until count) {
                                val scan = scans?.optJSONObject(index) ?: continue
                                val received = scan.optString("scan_type") == "HUB_RECEIVED"
                                val card = LinearLayout(this).apply {
                                    orientation = LinearLayout.VERTICAL
                                    setPadding(dp(12), dp(12), dp(12), dp(12))
                                    background = rounded(white, 10)
                                    elevation = dp(1).toFloat()
                                }
                                card.addView(makeText(scan.optString("tracking_id"), 15, navy, true))
                                val action = if (received) "हब पर प्राप्त" else "हब से रवाना"
                                val condition = when (scan.optString("package_condition")) {
                                    "GOOD" -> "सही"
                                    "DAMAGED" -> "क्षतिग्रस्त"
                                    "REPACK_REQUIRED" -> "दोबारा पैक जरूरी"
                                    else -> scan.optString("package_condition", "दर्ज नहीं")
                                }
                                card.addView(makeText(
                                    "$action • ${scan.optString("hub_name")}\nवजन: ${scan.optDouble("weight_kg")} kg • पैकेज: $condition\nकर्मचारी: ${scan.optString("scanned_by_name")}\nसमय: ${scan.optString("created_at")}",
                                    13, muted, false
                                ).apply { setPadding(0, dp(6), 0, 0) })
                                historyList.addView(card, itemParams())
                            }
                        }
                        val currentPage = historyOffset / historyPageSize + 1
                        val totalPages = if (historyTotal == 0) 1 else (historyTotal + historyPageSize - 1) / historyPageSize
                        historyPageLabel.text = "पेज $currentPage / $totalPages"
                        previousHistory.isEnabled = historyOffset > 0
                        nextHistory.isEnabled = historyOffset + count < historyTotal
                    },
                    onFailure = { error ->
                        historyStatus.text = error.message ?: "Hub Scan History लोड नहीं हुई।"
                        historyPageLabel.text = ""
                    }
                )
            }
        }
        previousHistory.setOnClickListener {
            loadHubHistory((historyOffset - historyPageSize).coerceAtLeast(0))
        }
        nextHistory.setOnClickListener {
            loadHubHistory(historyOffset + historyPageSize)
        }
        val searchHistoryButton = Button(this).apply {
            text = "History खोजें"
            setOnClickListener { loadHubHistory(0) }
        }
        page.addView(searchHistoryButton, itemParams())

        fun loadHubParcels() {
            list.removeAllViews()
            status.text = "हब के पार्सल लोड हो रहे हैं..."
            previousHubPage.isEnabled = false
            nextHubPage.isEnabled = false
            ApiClient.request("parcels?hubQueue=true&limit=$hubPageSize&page=$hubPage", accessToken = accessToken) { result ->
                result.fold(
                    onSuccess = { response ->
                        val parcels = response.optJSONArray("parcels")
                        val pagination = response.optJSONObject("pagination")
                        hubTotal = pagination?.optInt("total", parcels?.length() ?: 0) ?: (parcels?.length() ?: 0)
                        val count = parcels?.length() ?: 0
                        if (count == 0) {
                            status.text = if (hubTotal == 0) "अभी हब पर कार्रवाई वाला या हब से रवाना कोई पार्सल नहीं है।" else "इस पेज पर कोई पार्सल नहीं है।"
                        } else {
                            val needsAction = (0 until count).count { index ->
                                parcels?.optJSONObject(index)?.optString("status") in setOf("PICKED_UP", "HUB_RECEIVED")
                            }
                            status.text = "हब से संबंधित कुल पार्सल: $hubTotal  •  इस पेज पर: $count  •  कार्रवाई बाकी: $needsAction"
                            for (index in 0 until count) {
                                val parcel = parcels?.optJSONObject(index) ?: continue
                                val trackingId = parcel.optString("tracking_id")
                                val parcelStatus = parcel.optString("status")
                                val card = LinearLayout(this).apply {
                                    orientation = LinearLayout.VERTICAL
                                    setPadding(dp(14), dp(14), dp(14), dp(14))
                                    background = rounded(white, 12)
                                    elevation = dp(1).toFloat()
                                }
                                card.addView(makeText(trackingId, 16, navy, true))
                                val statusLabel = when (parcelStatus) {
                                    "PICKED_UP" -> "Pickup हो चुका — हब पर प्राप्ति दर्ज करें"
                                    "HUB_RECEIVED" -> "हब पर प्राप्त — जाँच के बाद Delivery के लिए भेजें"
                                    else -> "हब से Delivery के लिए रवाना"
                                }
                                card.addView(makeText(
                                    "$statusLabel\nभुगतान: ${parcel.optString("payment_status")}\nबुकिंग वजन: ${parcel.optDouble("weight_kg")} kg",
                                    14, muted, false
                                ).apply { setPadding(0, dp(7), 0, dp(8)) })
                                if (parcelStatus == "PICKED_UP" || parcelStatus == "HUB_RECEIVED") {
                                    val scan = Button(this).apply {
                                        text = if (parcelStatus == "PICKED_UP") "हब पर प्राप्ति और पैकेज जाँच" else "हब से Delivery के लिए रवाना करें"
                                        setOnClickListener { showOwnerHubScanDialog(trackingId, parcelStatus) { loadHubParcels() } }
                                    }
                                    card.addView(scan, itemParams())
                                }
                                list.addView(card, itemParams())
                            }
                        }
                        val totalPages = if (hubTotal == 0) 1 else (hubTotal + hubPageSize - 1) / hubPageSize
                        hubPageLabel.text = "पेज $hubPage / $totalPages"
                        previousHubPage.isEnabled = hubPage > 1
                        nextHubPage.isEnabled = hubPage * hubPageSize < hubTotal
                        limitNote.text = "हर पेज पर अधिकतम $hubPageSize पार्सल दिखेंगे।"
                    },
                    onFailure = { error ->
                        status.text = error.message ?: "हब के पार्सल लोड नहीं हुए।"
                        hubPageLabel.text = ""
                    }
                )
            }
        }
        previousHubPage.setOnClickListener {
            hubPage = (hubPage - 1).coerceAtLeast(1)
            loadHubParcels()
        }
        nextHubPage.setOnClickListener {
            if (hubPage * hubPageSize < hubTotal) {
                hubPage += 1
                loadHubParcels()
            }
        }
        refreshHubLists = { loadHubParcels(); loadHubHistory() }
        val refresh = Button(this).apply { text = "Hub सूची और History Refresh करें"; setOnClickListener { refreshHubLists?.invoke() } }
        page.addView(refresh, itemParams())
        val back = Button(this).apply {
            text = "मुख्य पेज पर वापस जाएँ"
            setTextColor(white)
            backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
            setOnClickListener { showHome() }
        }
        page.addView(back, itemParams())
        setContentView(scroll)
        if (accessToken.isNullOrBlank() || !ApiClient.isConfigured()) {
            status.text = "Owner लॉगिन और Backend HTTPS सर्वर जरूरी है।"
            refresh.isEnabled = false
        } else {
            loadHubParcels()
            loadHubHistory()
        }
    }
    private fun showOwnerParcelsScreen() {
        val scroll = ScrollView(this).apply { setBackgroundColor(backgroundColor); isFillViewport = true }
        val page = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(20), dp(22), dp(20), dp(30)) }
        scroll.addView(page)
        addHeader(page, "Parcel Management")
        addContextualHelp(
            page,
            "Owner पार्सल प्रबंधन सहायता",
            "पहले Tracking ID और पार्सल की वर्तमान स्थिति जाँचें। Delivery Partner असाइन करने से पहले उसका सक्रिय और Owner-approved होना तथा सेवा क्षेत्र मिलाना जरूरी है। भुगतान की पुष्टि केवल वास्तविक Cash receipt या सत्यापित UPI रिकॉर्ड से करें। हर बदलाव का audit record सुरक्षित रखें।"
        )
        val status = makeText("पार्सल लोड हो रहे हैं...", 14, muted, false).apply { setPadding(0, dp(14), 0, dp(12)) }
        page.addView(status)
        var reloadParcels: (() -> Unit)? = null
        val refresh = Button(this).apply {
            text = "सूची Refresh करें"
            setOnClickListener { reloadParcels?.invoke() }
        }
        page.addView(refresh, itemParams())
        val back = Button(this).apply {
            text = "मुख्य पेज पर वापस जाएँ"
            setTextColor(white)
            backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
            setOnClickListener { showHome() }
        }
        page.addView(back, itemParams())
        setContentView(scroll)
        fun render(json: JSONObject) {
            val parcels = json.optJSONArray("parcels")
            page.removeViews(5, (page.childCount - 5).coerceAtLeast(0))
            if (parcels == null || parcels.length() == 0) {
                status.text = "अभी कोई पार्सल बुकिंग नहीं है।"
                return
            }
            status.text = "कुल दिखाई गई बुकिंग: ${parcels.length()}"
            for (i in 0 until parcels.length()) {
                val p = parcels.optJSONObject(i) ?: continue
                val card = LinearLayout(this).apply {
                    orientation = LinearLayout.VERTICAL
                    setPadding(dp(14), dp(14), dp(14), dp(14))
                    background = rounded(white, 12)
                    elevation = dp(1).toFloat()
                }
                card.addView(makeText(p.optString("tracking_id"), 16, navy, true))
                val financeButton = Button(this).apply {
                    text = "भुगतान और कमाई का विवरण"
                    setOnClickListener { showOwnerParcelFinanceScreen(p.optString("tracking_id")) }
                }
                card.addView(financeButton, itemParams())
                card.addView(makeText(
                    "स्थिति: ${p.optString("status")}\nभुगतान: ${p.optString("payment_status")} (${p.optString("payment_method")})\nअंतिम कीमत: ₹${p.optLong("final_amount_paise") / 100.0}\nश्रेणी: ${p.optString("item_category")}\nवजन: ${p.optDouble("weight_kg")} kg",
                    14, muted, false
                ).apply { setPadding(0, dp(7), 0, dp(8)) })
                if (p.optString("status") in setOf("PICKED_UP", "HUB_RECEIVED")) {
                    val scanButton = Button(this).apply {
                        text = if (p.optString("status") == "PICKED_UP") "हब पर पार्सल प्राप्त करें" else "हब से Delivery के लिए भेजें"
                        setOnClickListener {
                            showOwnerHubScanDialog(
                                p.optString("tracking_id"),
                                p.optString("status"),
                                reloadParcels
                            )
                        }
                    }
                    card.addView(scanButton, itemParams())
                }
                if (p.optString("payment_status") == "PENDING" &&
                    p.optString("payment_method") == "CASH" &&
                    p.optLong("final_amount_paise") > 0 &&
                    p.optString("status") !in setOf("CANCELLED", "RETURNED")) {
                    val cashStatus = makeText(
                        "Cash मिलने के बाद ही पुष्टि करें।",
                        13, muted, false
                    ).apply { setPadding(0, dp(4), 0, dp(4)) }
                    card.addView(cashStatus)
                    val cashButton = Button(this).apply {
                        text = "Cash प्राप्ति की पुष्टि करें"
                        setOnClickListener {
                            AlertDialog.Builder(this@MainActivity)
                                .setTitle("Cash भुगतान की पुष्टि")
                                .setMessage("क्या इस पार्सल की पूरी Cash राशि वास्तव में प्राप्त हो चुकी है?")
                                .setNegativeButton("नहीं") { dialog, _ -> dialog.dismiss() }
                                .setPositiveButton("हाँ, प्राप्त हुई") { _, _ ->
                                    this.isEnabled = false
                                    cashStatus.text = "Cash भुगतान दर्ज हो रहा है..."
                                    ApiClient.request(
                                        "owner/parcels/${p.optString("tracking_id")}/cash-payment-confirmation",
                                        method = "PATCH",
                                        accessToken = accessToken
                                    ) { payment ->
                                        payment.fold(
                                            onSuccess = {
                                                cashStatus.text = "Cash भुगतान प्राप्त दर्ज हुआ।"
                                                reloadParcels?.invoke()
                                            },
                                            onFailure = { error ->
                                                cashStatus.text = error.message ?: "Cash भुगतान दर्ज नहीं हुआ।"
                                                this.isEnabled = true
                                            }
                                        )
                                    }
                                }
                                .show()
                        }
                    }
                    card.addView(cashButton, itemParams())
                }
                if (p.optString("status") == "QUOTE_PENDING") {
                    val trackingId = p.optString("tracking_id")
                    val weightKg = p.optDouble("weight_kg")
                    fun priceField(label: String, hint: String): EditText {
                        card.addView(makeText(label, 13, navy, true).apply { setPadding(0, dp(7), 0, dp(3)) })
                        return EditText(this).apply {
                            this.hint = hint
                            inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL
                            setPadding(dp(10), dp(8), dp(10), dp(8))
                            background = rounded(backgroundColor, 8)
                            card.addView(this, itemParams())
                        }
                    }
                    val distance = priceField("सत्यापित दूरी (KM)", "दूरी किलोमीटर में")
                    val aiPrice = priceField("सिस्टम का गणितीय सुझाव (₹)", "पहले सुझाव निकालें")
                    val ownerPrice = priceField("Owner द्वारा प्रस्तावित कीमत (₹)", "अपनी प्रस्तावित कीमत")
                    val approvedPrice = priceField("ग्राहक के लिए अंतिम मंजूर कीमत (₹)", "अंतिम कीमत")
                    val priceStatus = makeText("पहले दूरी भरकर कीमत का सुझाव निकालें।", 13, muted, false)
                    card.addView(priceStatus)
                    val confirmButton = Button(this).apply {
                        text = "ग्राहक की अंतिम कीमत Confirm करें"
                        isEnabled = false
                        setOnClickListener {
                            val approved = approvedPrice.text.toString().trim().toDoubleOrNull()
                                ?.takeIf { it > 0 && it <= 1000000 }?.let { kotlin.math.round(it * 100).toLong() }
                            if (approved == null) {
                                priceStatus.text = "अंतिम मंजूर कीमत सही भरें।"
                                return@setOnClickListener
                            }
                            this.isEnabled = false
                            ApiClient.request("owner/parcels/$trackingId/quote", method = "PATCH",
                                accessToken = accessToken,
                                body = JSONObject().put("amountPaise", approved)
                                    .put("note", "Final parcel price approved by NAJAKAT EXPRESS Owner")) { r ->
                                r.fold(
                                    onSuccess = { priceStatus.text = "अंतिम कीमत ग्राहक के लिए Confirm हो गई।" },
                                    onFailure = { e ->
                                        priceStatus.text = e.message ?: "कीमत Confirm नहीं हुई।"
                                        this.isEnabled = true
                                    }
                                )
                            }
                        }
                    }
                    val reviewButton = Button(this).apply {
                        text = "कीमत की समीक्षा सुरक्षित करें"
                        isEnabled = false
                        setOnClickListener {
                            fun toPaise(edit: EditText): Long? = edit.text.toString().trim().toDoubleOrNull()
                                ?.takeIf { it > 0 && it <= 1000000 }?.let { kotlin.math.round(it * 100).toLong() }
                            val ai = toPaise(aiPrice); val proposed = toPaise(ownerPrice); val approved = toPaise(approvedPrice)
                            val kmValue = distance.text.toString().trim().toDoubleOrNull()
                            if (ai == null || proposed == null || approved == null || kmValue == null || kmValue < 0) {
                                priceStatus.text = "सुझाव, दूरी और तीनों कीमतें सही भरें।"
                                return@setOnClickListener
                            }
                            val basis = JSONObject().put("weightKg", weightKg).put("distanceKm", kmValue)
                                .put("factors", org.json.JSONArray().put("Owner configured tariff").put("Owner verified distance"))
                            val body = JSONObject()
                                .put("aiSuggestedAmountPaise", ai)
                                .put("ownerProposedAmountPaise", proposed)
                                .put("approvedAmountPaise", approved)
                                .put("aiBasis", basis)
                            this.isEnabled = false
                            ApiClient.request("owner/parcels/$trackingId/price-review", method = "POST",
                                accessToken = accessToken, body = body) { r ->
                                r.fold(
                                    onSuccess = {
                                        priceStatus.text = "कीमत की समीक्षा सुरक्षित है। अब अंतिम कीमत की पुष्टि करें।"
                                        confirmButton.isEnabled = true
                                    },
                                    onFailure = { e ->
                                        priceStatus.text = e.message ?: "समीक्षा सुरक्षित नहीं हुई।"
                                        this.isEnabled = true
                                    }
                                )
                            }
                        }
                    }
                    val calculate = Button(this).apply {
                        text = "दर के अनुसार सुझाव निकालें"
                        setOnClickListener {
                            val kmValue = distance.text.toString().trim().toDoubleOrNull()
                            if (kmValue == null || kmValue < 0) {
                                priceStatus.text = "सत्यापित दूरी किलोमीटर में भरें।"
                                return@setOnClickListener
                            }
                            this.isEnabled = false
                            ApiClient.request("owner/pricing-suggestion/$trackingId", method = "POST",
                                accessToken = accessToken, body = JSONObject().put("distanceKm", kmValue)) { r ->
                                this.isEnabled = true
                                r.fold(
                                    onSuccess = { suggestion ->
                                        if (suggestion.optString("suggestionStatus") == "READY_FOR_OWNER_REVIEW") {
                                            val rupees = suggestion.optDouble("suggestedAmountPaise") / 100.0
                                            aiPrice.setText(rupees.toString())
                                            ownerPrice.setText(rupees.toString())
                                            approvedPrice.setText(rupees.toString())
                                            reviewButton.isEnabled = true
                                            priceStatus.text = "गणना पूरी। Owner अपनी प्रस्तावित और अंतिम कीमत जाँचकर बदल सकता है।"
                                        } else {
                                            priceStatus.text = suggestion.optString("message", "पहले Pricing Settings में दरें भरें।")
                                        }
                                    },
                                    onFailure = { e -> priceStatus.text = e.message ?: "सुझाव नहीं निकल सका।" }
                                )
                            }
                        }
                    }
                    card.addView(calculate, itemParams())
                    card.addView(reviewButton, itemParams())
                    card.addView(confirmButton, itemParams())
                }
                if (p.optString("status") == "BOOKED" &&
                    p.optString("payment_status") == "PAID") {
                    val assignmentStatus = makeText(
                        "भुगतान सत्यापित है। अब मंजूर Delivery Partner को Pickup सौंप सकते हैं।",
                        13, muted, false
                    ).apply { setPadding(0, dp(6), 0, dp(6)) }
                    card.addView(assignmentStatus)
                    val assignButton = Button(this).apply {
                        text = "Delivery Partner को Pickup सौंपें"
                        setOnClickListener {
                            showAssignDeliveryDialog(p.optString("tracking_id"), assignmentStatus, p.optString("pickup_area"))
                        }
                    }
                    card.addView(assignButton, itemParams())
                } else if (p.optString("status") == "BOOKED" &&
                    p.optString("payment_status") != "PAID") {
                    card.addView(makeText(
                        "Pickup सौंपने से पहले भुगतान की पुष्टि जरूरी है।",
                        13, muted, false
                    ).apply { setPadding(0, dp(6), 0, dp(4)) })
                }
                if (p.optString("status") == "DELIVERED" &&
                    p.optString("payment_status") == "PAID") {
                    card.addView(makeText(
                        "पार्सल सफलतापूर्वक पहुँचा और भुगतान प्राप्त है। अब वास्तविक तय रकम भरकर Seller/Delivery कमाई दर्ज करें।",
                        13, muted, false
                    ).apply { setPadding(0, dp(8), 0, dp(5)) })
                    val sellerAmount = EditText(this).apply {
                        hint = if (p.optLong("seller_id") > 0) "Seller की कमाई (₹)" else "Customer booking: Seller कमाई ₹0"
                        inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL
                        setPadding(dp(10), dp(8), dp(10), dp(8))
                        background = rounded(backgroundColor, 8)
                        if (p.optLong("seller_id") <= 0) {
                            setText("0")
                            isEnabled = false
                        }
                    }
                    val deliveryAmount = EditText(this).apply {
                        hint = "Delivery Partner की कमाई (₹)"
                        inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL
                        setPadding(dp(10), dp(8), dp(10), dp(8))
                        background = rounded(backgroundColor, 8)
                    }
                    val allocationNote = EditText(this).apply {
                        hint = "रकम तय करने का कारण / Owner Note"
                        setPadding(dp(10), dp(8), dp(10), dp(8))
                        background = rounded(backgroundColor, 8)
                    }
                    card.addView(sellerAmount, itemParams())
                    card.addView(deliveryAmount, itemParams())
                    card.addView(allocationNote, itemParams())
                    val allocationStatus = makeText(
                        "रकम खुद जाँचकर भरें। यह बैंक भुगतान नहीं, केवल Pending Ledger रिकॉर्ड बनाएगा।",
                        12, muted, false
                    )
                    card.addView(allocationStatus)
                    val allocationButton = Button(this).apply {
                        text = "कमाई की Pending Entry बनाएँ"
                        setOnClickListener {
                            val sellerPaise = sellerAmount.text.toString().trim().toDoubleOrNull()
                                ?.takeIf { it >= 0 && it <= 1000000 }
                                ?.let { kotlin.math.round(it * 100).toLong() }
                            val deliveryPaise = deliveryAmount.text.toString().trim().toDoubleOrNull()
                                ?.takeIf { it > 0 && it <= 1000000 }
                                ?.let { kotlin.math.round(it * 100).toLong() }
                            val note = allocationNote.text.toString().trim()
                            if (sellerPaise == null || deliveryPaise == null || note.length < 5) {
                                allocationStatus.text = "Seller/Delivery की रकम और कम से कम 5 अक्षर का कारण भरें।"
                                return@setOnClickListener
                            }
                            isEnabled = false
                            allocationStatus.text = "कमाई की Entry सुरक्षित हो रही है..."
                            val body = JSONObject()
                                .put("sellerEarningPaise", sellerPaise)
                                .put("deliveryEarningPaise", deliveryPaise)
                                .put("note", note)
                            ApiClient.request(
                                "owner/parcels/${p.optString("tracking_id")}/payout-allocation",
                                method = "POST", accessToken = accessToken, body = body
                            ) { result ->
                                result.fold(
                                    onSuccess = {
                                        allocationStatus.text = "Pending कमाई की Entry बन गई। पैसा अभी Transfer नहीं हुआ।"
                                        reloadParcels?.invoke()
                                    },
                                    onFailure = { error ->
                                        allocationStatus.text = error.message ?: "कमाई की Entry नहीं बनी।"
                                        isEnabled = true
                                    }
                                )
                            }
                        }
                    }
                    card.addView(allocationButton, itemParams())
                }
                page.addView(card, itemParams())
            }
        }
        fun load() {
            status.text = "पार्सल लोड हो रहे हैं..."
            ApiClient.request("parcels?limit=100&page=1", accessToken = accessToken) { result ->
                result.fold(
                    onSuccess = { render(it) },
                    onFailure = { e -> status.text = e.message ?: "पार्सल लोड नहीं हुए।" }
                )
            }
        }
        reloadParcels = { load() }
        if (accessToken.isNullOrBlank() || !ApiClient.isConfigured()) {
            status.text = "Owner लॉगिन और Backend HTTPS सर्वर जरूरी है।"
            refresh.isEnabled = false
        } else load()
    }


    private fun showAssignDeliveryDialog(trackingId: String, statusView: TextView, pickupArea: String = "") {
        if (trackingId.isBlank() || accessToken.isNullOrBlank()) {
            statusView.text = "Owner लॉगिन या Tracking ID उपलब्ध नहीं है।"
            return
        }
        statusView.text = "मंजूर Delivery Partner की सूची लोड हो रही है..."
        val blockNames = mapOf(
            "PURNIA_EAST" to "Purnia East", "KASBA" to "Kasba", "AMOUR" to "Amour",
            "BAISA" to "Baisa", "BAISI" to "Baisi", "BANMANKHI" to "Banmankhi",
            "BARHARA_KOTHI" to "Barhara Kothi", "BHAWANIPUR" to "Bhawanipur",
            "DAGARUA" to "Dagarua", "DHAMDAHA" to "Dhamdaha", "JALALGARH" to "Jalalgarh",
            "KRITYANAND_NAGAR" to "Krityanand Nagar", "RUPAULI" to "Rupauli",
            "SRINAGAR" to "Srinagar"
        )
        val blockName = blockNames[pickupArea.trim().uppercase()]
        val partnerPath = if (blockName != null) {
            "owner-operations/delivery-partners?serviceArea=" +
                java.net.URLEncoder.encode("$blockName, Purnia", "UTF-8") + "&limit=100&offset=0"
        } else {
            "owner/approvals?status=APPROVED&limit=100&offset=0"
        }
        ApiClient.request(partnerPath, accessToken = accessToken) { result ->
            result.fold(
                onSuccess = { response ->
                    val partners = response.optJSONArray("deliveryPartners")
                    if (partners == null || partners.length() == 0) {
                        statusView.text = "कोई सक्रिय मंजूर Delivery Partner उपलब्ध नहीं है।"
                        return@fold
                    }
                    val eligible = mutableListOf<Pair<Int, String>>()
                    for (index in 0 until partners.length()) {
                        val partner = partners.optJSONObject(index) ?: continue
                        // The Owner directory endpoint already filters active, approved partners and does not return is_active.
                        // Only apply this check when the response explicitly includes the field (legacy approvals endpoint).
                        if (partner.has("is_active") && !partner.optBoolean("is_active")) continue
                        val id = partner.optInt("id", partner.optInt("user_id"))
                        if (id <= 0) continue
                        val name = partner.optString("full_name", "Delivery Partner")
                        val phone = partner.optString("phone")
                        eligible.add(id to "$name  •  $phone")
                    }
                    if (eligible.isEmpty()) {
                        statusView.text = "कोई सक्रिय मंजूर Delivery Partner उपलब्ध नहीं है।"
                        return@fold
                    }
                    val labels = eligible.map { it.second }.toTypedArray()
                    AlertDialog.Builder(this)
                        .setTitle("Delivery Partner चुनें")
                        .setItems(labels) { _, selected ->
                            val chosen = eligible[selected]
                            AlertDialog.Builder(this)
                                .setTitle("Pickup सौंपने की पुष्टि")
                                .setMessage("क्या यह पार्सल ${chosen.second} को सौंपना है?\nTracking ID: $trackingId")
                                .setNegativeButton("वापस") { dialog, _ -> dialog.dismiss() }
                                .setPositiveButton("हाँ, सौंपें") { _, _ ->
                                    statusView.text = "Pickup सौंपा जा रहा है..."
                                    ApiClient.request(
                                        "owner/parcels/$trackingId/assign-delivery",
                                        method = "PATCH",
                                        accessToken = accessToken,
                                        body = JSONObject().put("deliveryPartnerId", chosen.first)
                                    ) { assignment ->
                                        assignment.fold(
                                            onSuccess = {
                                                statusView.text = "Pickup मंजूर Delivery Partner को सौंप दिया गया। सूची Refresh करें।"
                                            },
                                            onFailure = { error ->
                                                statusView.text = error.message ?: "Pickup नहीं सौंपा जा सका।"
                                            }
                                        )
                                    }
                                }
                                .show()
                        }
                        .setNegativeButton("रद्द करें", null)
                        .show()
                },
                onFailure = { error ->
                    statusView.text = error.message ?: "Delivery Partner की सूची नहीं मिली।"
                }
            )
        }
    }


    private fun showOwnerSellerPickupReviewScreen() {
        if (BuildConfig.APP_ROLE != "owner") { showHome(); return }
        val scroll = ScrollView(this).apply { setBackgroundColor(backgroundColor); isFillViewport = true }
        val page = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(20), dp(22), dp(20), dp(30)) }
        scroll.addView(page)
        addHeader(page, "Seller Pickup Review")
        page.addView(makeText(
            "Seller के नए Pickup पते की जाँच करें। दुकान/घर का पता और चुना गया सत्यापित इलाका देखकर ही मंजूरी दें। मंजूरी या अस्वीकृति का कारण लिखना जरूरी है।",
            14, muted, false
        ).apply { setPadding(0, dp(12), 0, dp(12)) })
        val status = makeText("लंबित पते लोड हो रहे हैं...", 14, muted, false).apply { setPadding(0, dp(8), 0, dp(10)) }
        page.addView(status)
        val records = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        page.addView(records)
        var selectedStatus = "PENDING"
        fun load() {
            status.text = "पिकअप पते लोड हो रहे हैं..."
            records.removeAllViews()
            ApiClient.request("owner/seller-pickup-locations?status=$selectedStatus&limit=50&offset=0", accessToken = accessToken) { result ->
                result.fold(
                    onSuccess = { response ->
                        records.removeAllViews()
                        val rows = response.optJSONArray("pickupLocations")
                        if (rows == null || rows.length() == 0) {
                            status.text = "इस स्थिति में कोई पिकअप पता नहीं मिला।"
                            return@fold
                        }
                        status.text = "कुल ${response.optJSONObject("pagination")?.optInt("total", rows.length()) ?: rows.length()} रिकॉर्ड"
                        for (i in 0 until rows.length()) {
                            val item = rows.optJSONObject(i) ?: continue
                            val id = item.optInt("id")
                            val card = LinearLayout(this@MainActivity).apply {
                                orientation = LinearLayout.VERTICAL
                                setPadding(dp(14), dp(14), dp(14), dp(14))
                                background = rounded(white, 12)
                                elevation = dp(1).toFloat()
                            }
                            card.addView(makeText(item.optString("business_name", "Seller"), 16, navy, true))
                            card.addView(makeText(
                                "Seller: ${item.optString("seller_name")}\nमोबाइल: ${item.optString("seller_phone")}\nपता: ${item.optString("address_line")}\nपहचान: ${item.optString("landmark").ifBlank { "नहीं दी गई" }}\nइलाका: ${item.optString("locality_name")}, ${item.optString("block_name")}\nPost Office: ${item.optString("post_office_name")} • PIN: ${item.optString("pincode")}\nस्थिति: ${item.optString("status")}",
                                14, muted, false
                            ).apply { setPadding(0, dp(8), 0, dp(10)) })
                            if (selectedStatus == "PENDING") {
                                val approve = Button(this@MainActivity).apply {
                                    text = "पता मंजूर करें"
                                    isAllCaps = false
                                    setOnClickListener { reviewSellerPickup(id, "APPROVED", status) { load() } }
                                }
                                val reject = Button(this@MainActivity).apply {
                                    text = "पता अस्वीकार करें"
                                    isAllCaps = false
                                    setOnClickListener { reviewSellerPickup(id, "REJECTED", status) { load() } }
                                }
                                card.addView(approve, itemParams())
                                card.addView(reject, itemParams())
                            }
                            records.addView(card, itemParams())
                        }
                    },
                    onFailure = { error -> status.text = error.message ?: "रिकॉर्ड लोड नहीं हुए।" }
                )
            }
        }
        val filters = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        listOf("PENDING", "APPROVED", "REJECTED").forEach { value ->
            filters.addView(Button(this).apply {
                text = when (value) { "PENDING" -> "लंबित"; "APPROVED" -> "मंजूर"; else -> "अस्वीकृत" }
                isAllCaps = false
                setOnClickListener { selectedStatus = value; load() }
            }, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
        }
        page.addView(filters, itemParams())
        page.addView(Button(this).apply { text = "Refresh"; setOnClickListener { load() } }, itemParams())
        page.addView(Button(this).apply { text = "मुख्य पेज पर वापस जाएँ"; setOnClickListener { showHome() } }, itemParams())
        setContentView(scroll)
        if (accessToken.isNullOrBlank() || !ApiClient.isConfigured()) status.text = "Owner लॉगिन और HTTPS Backend जरूरी है।"
        else load()
    }

    private fun reviewSellerPickup(
        id: Int,
        decision: String,
        status: TextView,
        refresh: () -> Unit
    ) {
        if (id <= 0 || accessToken.isNullOrBlank()) { status.text = "Owner लॉगिन या पता पहचान उपलब्ध नहीं है।"; return }
        val note = EditText(this).apply {
            hint = "जाँच का कारण कम से कम 5 अक्षर लिखें"
            minLines = 2
            setPadding(dp(12), dp(10), dp(12), dp(10))
        }
        AlertDialog.Builder(this)
            .setTitle(if (decision == "APPROVED") "Pickup पता मंजूर करें" else "Pickup पता अस्वीकार करें")
            .setMessage("पहले Seller का पता और इलाका स्वयं जाँचें। यह निर्णय रिकॉर्ड और Checkout पात्रता को प्रभावित करेगा।")
            .setView(note)
            .setNegativeButton("वापस", null)
            .setPositiveButton("निर्णय सेव करें", null)
            .create().also { dialog ->
                dialog.setOnShowListener {
                    dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                        val reason = note.text.toString().trim()
                        if (reason.length < 5) { note.error = "कम से कम 5 अक्षर लिखें"; return@setOnClickListener }
                        dialog.getButton(AlertDialog.BUTTON_POSITIVE).isEnabled = false
                        status.text = "Owner का निर्णय सुरक्षित किया जा रहा है..."
                        val body = JSONObject().put("status", decision).put("note", reason)
                        ApiClient.request("owner/seller-pickup-locations/$id/review", method = "PATCH", accessToken = accessToken, body = body) { result ->
                            result.fold(
                                onSuccess = { response -> status.text = response.optString("message", "निर्णय सेव हो गया।"); dialog.dismiss(); refresh() },
                                onFailure = { error -> status.text = error.message ?: "निर्णय सेव नहीं हुआ।"; dialog.getButton(AlertDialog.BUTTON_POSITIVE).isEnabled = true }
                            )
                        }
                    }
                }
                dialog.show()
            }
    }

    private fun showOwnerServiceableLocalitiesScreen() {
        if (BuildConfig.APP_ROLE != "owner") {
            showHome()
            return
        }
        val scroll = ScrollView(this).apply { setBackgroundColor(backgroundColor); isFillViewport = true }
        val page = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(20), dp(22), dp(20), dp(30)) }
        scroll.addView(page)
        addHeader(page, "Serviceable Localities")
        page.addView(makeText(
            "पूर्णिया के 14 लॉन्च प्रखंडों में गाँव/मोहल्ला और पोस्ट ऑफिस दर्ज करें। नया रिकॉर्ड पहले PENDING VERIFICATION रहेगा। सही सरकारी/विश्वसनीय स्रोत जाँचने के बाद ही उसे ACTIVE करें।",
            14, muted, false
        ).apply { setPadding(0, dp(10), 0, dp(14)) })

        fun field(label: String, hint: String, numeric: Boolean = false): EditText {
            page.addView(makeText(label, 14, navy, true).apply { setPadding(0, dp(8), 0, dp(4)) })
            return EditText(this).apply {
                this.hint = hint
                inputType = if (numeric) InputType.TYPE_CLASS_NUMBER else InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES
                setPadding(dp(12), dp(10), dp(12), dp(10))
                background = rounded(white, 9)
                page.addView(this, itemParams())
            }
        }

        val locality = field("गाँव / मोहल्ला / Locality", "जैसे: अमौर बाजार")
        page.addView(makeText("प्रखंड / Block", 14, navy, true).apply { setPadding(0, dp(10), 0, dp(4)) })
        val blockNames = listOf(
            "Purnia East", "Kasba", "Amour", "Baisa", "Baisi", "Banmankhi",
            "Barhara Kothi", "Bhawanipur", "Dagarua", "Dhamdaha", "Jalalgarh",
            "Krityanand Nagar", "Rupauli", "Srinagar"
        )
        val block = Spinner(this).apply {
            adapter = ArrayAdapter(this@MainActivity, android.R.layout.simple_spinner_dropdown_item, blockNames)
            background = rounded(white, 9)
        }
        page.addView(block, itemParams())
        val postOffice = field("Post Office", "जैसे: Amour S.O")
        val pin = field("6 अंकों का PIN Code", "जैसे: 854315", true).apply {
            filters = arrayOf(InputFilter.LengthFilter(6))
        }
        val status = makeText("इलाके की सूची लोड हो रही है...", 14, muted, false).apply {
            setPadding(0, dp(12), 0, dp(8))
        }
        page.addView(status)
        val records = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        page.addView(records)
        var loadList: () -> Unit = {}

        fun renderList(json: JSONObject) {
            records.removeAllViews()
            val items = json.optJSONArray("localities")
            if (items == null || items.length() == 0) {
                records.addView(makeText("अभी कोई इलाका दर्ज नहीं है।", 14, muted, false))
                return
            }
            for (i in 0 until items.length()) {
                val item = items.optJSONObject(i) ?: continue
                val id = item.optInt("id")
                val currentStatus = item.optString("status")
                val card = LinearLayout(this).apply {
                    orientation = LinearLayout.VERTICAL
                    setPadding(dp(12), dp(12), dp(12), dp(12))
                    background = rounded(white, 10)
                }
                card.addView(makeText(
                    "${item.optString("localityName")} • ${item.optString("blockName")}\nPost Office: ${item.optString("postOfficeName")} • PIN: ${item.optString("pincode")}\nस्थिति: $currentStatus",
                    14, navy, true
                ))
                if (currentStatus != "ACTIVE") {
                    val source = EditText(this).apply {
                        hint = "सत्यापन स्रोत (जैसे India Post / सरकारी रिकॉर्ड)"
                        setPadding(dp(10), dp(8), dp(10), dp(8))
                        background = rounded(backgroundColor, 8)
                    }
                    card.addView(source, itemParams())
                    val activate = Button(this).apply {
                        text = "सत्यापन दर्ज करके ACTIVE करें"
                        isAllCaps = false
                        setOnClickListener {
                            val sourceText = source.text.toString().trim()
                            if (sourceText.length < 5) {
                                showMessage("पहले सत्यापन का सही स्रोत लिखें।")
                                return@setOnClickListener
                            }
                            isEnabled = false
                            val verifiedAt = java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSSXXX", Locale.US).format(java.util.Date())
                            val body = JSONObject().put("status", "ACTIVE")
                                .put("verificationSource", sourceText).put("verifiedAt", verifiedAt)
                            ApiClient.request("owner-operations/serviceable-localities/$id/status", method = "PATCH", accessToken = accessToken, body = body) { result ->
                                isEnabled = true
                                result.fold(
                                    onSuccess = { status.text = "इलाका सक्रिय हुआ।"; loadList() },
                                    onFailure = { e -> showMessage(e.message ?: "स्थिति नहीं बदली।") }
                                )
                            }
                        }
                    }
                    card.addView(activate, itemParams())
                } else {
                    val pause = Button(this).apply {
                        text = "इलाका अस्थायी रूप से बंद करें"
                        isAllCaps = false
                        setOnClickListener {
                            AlertDialog.Builder(this@MainActivity)
                                .setTitle("इलाका बंद करें?")
                                .setMessage("इस इलाके में नई बुकिंग रोक दी जाएगी।")
                                .setNegativeButton("नहीं", null)
                                .setPositiveButton("हाँ") { _, _ ->
                                    ApiClient.request("owner-operations/serviceable-localities/$id/status", method = "PATCH",
                                        accessToken = accessToken, body = JSONObject().put("status", "PAUSED")) { result ->
                                        result.fold(onSuccess = { status.text = "इलाका बंद किया गया।"; loadList() },
                                            onFailure = { e -> showMessage(e.message ?: "स्थिति नहीं बदली।") })
                                    }
                                }.show()
                        }
                    }
                    card.addView(pause, itemParams())
                }
                records.addView(card, itemParams())
            }
        }

        fun loadListImpl() {
            status.text = "इलाके लोड हो रहे हैं..."
            ApiClient.request("owner-operations/serviceable-localities", accessToken = accessToken) { result ->
                result.fold(onSuccess = { renderList(it); status.text = "इलाके अपडेट हो गए।" },
                    onFailure = { e -> status.text = e.message ?: "इलाके लोड नहीं हुए।" })
            }
        }
        loadList = { loadListImpl() }

        val add = Button(this).apply {
            text = "इलाका लंबित सूची में जोड़ें"
            isAllCaps = false
            setTextColor(white)
            backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
            setOnClickListener {
                val name = locality.text.toString().trim()
                val office = postOffice.text.toString().trim()
                val code = pin.text.toString().trim()
                if (name.length < 2 || office.length < 2 || !code.matches(Regex("^[0-9]{6}$"))) {
                    status.text = "गाँव/मोहल्ला, पोस्ट ऑफिस और सही 6 अंकों का PIN भरें।"
                    return@setOnClickListener
                }
                isEnabled = false
                val body = JSONObject().put("localityName", name)
                    .put("blockName", blockNames[block.selectedItemPosition])
                    .put("postOfficeName", office).put("pincode", code)
                ApiClient.request("owner-operations/serviceable-localities", method = "POST", accessToken = accessToken, body = body) { result ->
                    isEnabled = true
                    result.fold(
                        onSuccess = {
                            locality.text.clear(); postOffice.text.clear(); pin.text.clear()
                            status.text = "इलाका PENDING VERIFICATION में जोड़ा गया।"
                            loadList()
                        },
                        onFailure = { e -> status.text = e.message ?: "इलाका दर्ज नहीं हुआ।" }
                    )
                }
            }
        }
        page.addView(add, itemParams())
        val refresh = Button(this).apply {
            text = "सूची Refresh करें"
            setOnClickListener { loadList() }
        }
        page.addView(refresh, itemParams())
        val back = Button(this).apply {
            text = "Owner Control Center पर वापस जाएँ"
            setOnClickListener { showOwnerControlCenterScreen() }
        }
        page.addView(back, itemParams())
        setContentView(scroll)
        if (accessToken.isNullOrBlank() || !ApiClient.isConfigured()) {
            status.text = "Owner लॉगिन और HTTPS Backend जरूरी है।"
            add.isEnabled = false
            return
        }
        loadList()
    }

    /**
     * Owner-only navigation hub. Every shortcut opens an existing authenticated screen;
     * this page performs no financial or operational action by itself.
     */
    private fun showOwnerControlCenterScreen() {
        if (BuildConfig.APP_ROLE != "owner") {
            showHome()
            return
        }

        val scroll = ScrollView(this).apply {
            setBackgroundColor(backgroundColor)
            isFillViewport = true
        }
        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(22), dp(20), dp(30))
        }
        scroll.addView(page)
        addHeader(page, "Owner Control Center")
        page.addView(
            makeText(
                "कंपनी के संचालन, भुगतान और मंजूरी के लिए एक जगह। नीचे किसी सुविधा को खोलें। इस स्क्रीन से अपने-आप कोई भुगतान, रिफंड या पार्सल कार्रवाई नहीं होगी।",
                14, muted, false
            ).apply { setPadding(0, dp(12), 0, dp(16)) }
        )

        val shortcuts = listOf(
            "आज का Dashboard" to { showOwnerDashboardScreen() },
            "सभी Parcels" to { showOwnerParcelsScreen() },
            "Hub Scanning और Dispatch" to { showOwnerHubManagementScreen() },
            "Seller मंजूरी" to { showApprovalScreen(true) },
            "Delivery Partner मंजूरी" to { showApprovalScreen(false) },
            "Payments और Payout Review" to { showOwnerPayoutReviewScreen() },
            "आज की कमाई और कारोबार रिपोर्ट" to { showOwnerDailyReportScreen() },
            "Payment Register" to { showOwnerPaymentRegisterScreen() },
            "Refund Review" to { showOwnerRefundReviewScreen() },
            "Delivery OTP" to { showOwnerOtpScreen() },
            "Serviceable Localities (इलाका रजिस्टर)" to { showOwnerServiceableLocalitiesScreen() },
            "Owner Activity Log" to { showOwnerActivityLogScreen() },
            "Customer और Staff Support" to { showSupportScreen() },
            "Pricing और Commission" to { showOwnerPricingScreen() }
        )

        shortcuts.forEach { (label, action) ->
            val button = Button(this).apply {
                text = label
                isAllCaps = false
                setTextColor(navy)
                backgroundTintList = android.content.res.ColorStateList.valueOf(white)
                setOnClickListener { action() }
            }
            page.addView(button, itemParams())
        }

        val back = Button(this).apply {
            text = "मुख्य पेज पर वापस जाएँ"
            isAllCaps = false
            setTextColor(white)
            backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
            setOnClickListener { showHome() }
        }
        page.addView(back, itemParams())
        setContentView(scroll)
    }

    private fun showOwnerDashboardScreen() {
        val scroll = ScrollView(this).apply {
            setBackgroundColor(backgroundColor)
            isFillViewport = true
        }
        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(22), dp(20), dp(30))
        }
        scroll.addView(page)
        addHeader(page, "Owner Dashboard")
        val controlCenter = Button(this).apply {
            text = "Owner Control Center खोलें"
            isAllCaps = false
            setTextColor(navy)
            backgroundTintList = android.content.res.ColorStateList.valueOf(white)
            setOnClickListener { showOwnerControlCenterScreen() }
        }
        page.addView(controlCenter, itemParams())
        val status = makeText("रिपोर्ट लोड हो रही है...", 14, muted, false).apply {
            setPadding(0, dp(14), 0, dp(12))
        }
        page.addView(status)
        var reloadDashboard: (() -> Unit)? = null
        val refresh = Button(this).apply {
            text = "रिपोर्ट Refresh करें"
            setOnClickListener { reloadDashboard?.invoke() }
        }
        page.addView(refresh, itemParams())
        val back = Button(this).apply {
            text = "मुख्य पेज पर वापस जाएँ"
            setTextColor(white)
            backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
            setOnClickListener { showHome() }
        }
        page.addView(back, itemParams())
        setContentView(scroll)

        fun addMetric(label: String, value: String) {
            val card = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(dp(14), dp(12), dp(14), dp(12))
                background = rounded(white, 12)
                elevation = dp(1).toFloat()
            }
            card.addView(makeText(label, 13, muted, false))
            card.addView(makeText(value, 20, navy, true).apply {
                setPadding(0, dp(5), 0, 0)
            })
            page.addView(card, itemParams())
        }
        fun money(paise: Long): String = String.format("₹%.2f", paise / 100.0)

        fun render(root: JSONObject) {
            val dashboard = root.optJSONObject("dashboard") ?: root
            val parcels = dashboard.optJSONObject("parcels") ?: JSONObject()
            val payments = dashboard.optJSONObject("payments") ?: JSONObject()
            val payouts = dashboard.optJSONObject("payouts") ?: JSONObject()
            val people = dashboard.optJSONObject("people") ?: JSONObject()
            val approvals = dashboard.optJSONObject("pendingApprovals") ?: JSONObject()
            page.removeViews(4, (page.childCount - 4).coerceAtLeast(0))
            status.text = "रिपोर्ट अपडेट: " + dashboard.optString("generatedAt", "अभी")
            addMetric("कुल पार्सल बुकिंग", parcels.optInt("total").toString())
            addMetric("कीमत तय होने की प्रतीक्षा", parcels.optInt("awaitingQuote").toString())
            addMetric("सक्रिय पार्सल", parcels.optInt("active").toString())
            addMetric("डिलीवर पार्सल", parcels.optInt("delivered").toString())
            addMetric("कंपनी को प्राप्त भुगतान", money(payments.optLong("receivedPaise")))
            addMetric("बाकी / लंबित भुगतान", money(payments.optLong("pendingPaise")))
            val paymentMethods = payments.optJSONArray("byMethod")
            fun methodTotal(method: String, field: String): Long {
                if (paymentMethods == null) return 0L
                for (index in 0 until paymentMethods.length()) {
                    val item = paymentMethods.optJSONObject(index) ?: continue
                    if (item.optString("method") == method) return item.optLong(field)
                }
                return 0L
            }
            addMetric("Cash से प्राप्त भुगतान", money(methodTotal("CASH", "receivedPaise")))
            addMetric("UPI से प्राप्त भुगतान", money(methodTotal("UPI", "receivedPaise")))
            val commission = dashboard.optJSONObject("companyCommission") ?: JSONObject()
            addMetric("कंपनी कमीशन कुल", money(commission.optLong("totalPaise")))
            addMetric("कंपनी कमीशन प्राप्त / सेटल", money(commission.optLong("settledPaise")))
            addMetric("कंपनी कमीशन बाकी", money(commission.optLong("unsettledPaise")))
            addMetric("Seller/Delivery को लंबित भुगतान", money(payouts.optLong("pendingPaise")))
            addMetric("मंजूरी के लिए Seller", approvals.optInt("sellers").toString())
            addMetric("मंजूरी के लिए Delivery Partner", approvals.optInt("deliveryPartners").toString())
            addMetric("सक्रिय ग्राहक / Seller / Delivery",
                "${people.optInt("customers")} / ${people.optInt("sellers")} / ${people.optInt("deliveryPartners")}")
            val recent = dashboard.optJSONArray("recentParcels")
            page.addView(makeText("हाल की बुकिंग", 17, navy, true).apply {
                setPadding(0, dp(16), 0, dp(8))
            })
            if (recent == null || recent.length() == 0) {
                page.addView(makeText("अभी कोई बुकिंग उपलब्ध नहीं है।", 14, muted, false))
            } else {
                for (i in 0 until recent.length()) {
                    val parcel = recent.optJSONObject(i) ?: continue
                    page.addView(makeText(
                        "${parcel.optString("tracking_id")}  •  ${parcel.optString("status")}\nभुगतान: ${parcel.optString("payment_status")}  •  कीमत: ${money(parcel.optLong("final_amount_paise"))}",
                        14, muted, false
                    ).apply {
                        setPadding(dp(12), dp(10), dp(12), dp(10))
                        background = rounded(white, 8)
                    }, itemParams())
                }
            }
        }

        fun loadDashboard() {
            status.text = "रिपोर्ट लोड हो रही है..."
            ApiClient.request("owner/dashboard", accessToken = accessToken) { result ->
                result.fold(
                    onSuccess = { render(it) },
                    onFailure = { e -> status.text = e.message ?: "रिपोर्ट लोड नहीं हुई।" }
                )
            }
        }
        reloadDashboard = { loadDashboard() }
        if (accessToken.isNullOrBlank() || !ApiClient.isConfigured()) {
            status.text = "Owner लॉगिन और Backend HTTPS सर्वर जरूरी है।"
            refresh.isEnabled = false
        } else loadDashboard()
    }

    private fun showOwnerPayoutReviewScreen() {
        val scroll = ScrollView(this).apply { setBackgroundColor(backgroundColor); isFillViewport = true }
        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(22), dp(20), dp(30))
        }
        scroll.addView(page)
        addHeader(page, "Owner Payout Review")
        addContextualHelp(page, "Owner भुगतान मंजूरी", "Seller और Delivery Partner की ledger entry, Tracking ID, रकम और नोट जाँचें। मंजूरी केवल रिकॉर्ड की स्थिति बदलती है; इससे बैंक या UPI ट्रांसफर नहीं होता। वास्तविक भुगतान अलग से पूरा और सत्यापित करके ही Paid दर्ज करें।")
        val status = makeText("भुगतान रिकॉर्ड लोड हो रहा है...", 14, muted, false)
        page.addView(status)
        setContentView(scroll)

        var selectedStatus = "PENDING"
        fun statusLabel(value: String): String = when (value) {
            "PENDING" -> "लंबित"
            "APPROVED" -> "मंजूर"
            "PAID" -> "भुगतान हो चुका"
            "REVERSED" -> "वापस समायोजित"
            else -> value
        }

        var selectedOffset = 0
        fun loadEntries(filter: String = selectedStatus, offset: Int = 0) {
            selectedStatus = filter
            selectedOffset = offset
            status.text = "${statusLabel(filter)} भुगतान रिकॉर्ड लोड हो रहे हैं..."
            page.removeViews(10, (page.childCount - 10).coerceAtLeast(0))
            ApiClient.request("owner/payout-ledger?status=$filter&limit=100&offset=$offset", accessToken = accessToken) { result ->
                result.fold(
                    onSuccess = { response ->
                        val entries = response.optJSONArray("entries")
                        val totals = response.optJSONObject("totals")
                        val pagination = response.optJSONObject("pagination")
                        if (totals != null) {
                            val totalsCard = LinearLayout(this).apply {
                                orientation = LinearLayout.VERTICAL
                                setPadding(dp(14), dp(12), dp(14), dp(12))
                                background = rounded(white, 12)
                                elevation = dp(1).toFloat()
                            }
                            fun rupees(key: String): String =
                                "₹" + String.format("%.2f", totals.optLong(key) / 100.0)
                            totalsCard.addView(makeText("सभी भुगतान रिकॉर्ड का कुल हिसाब", 15, navy, true))
                            totalsCard.addView(makeText(
                                "लंबित: ${rupees("pendingPaise")}\nमंजूर: ${rupees("approvedPaise")}\nभुगतान हो चुका: ${rupees("paidPaise")}",
                                14, muted, false
                            ))
                            page.addView(totalsCard, itemParams())
                        }
                        val matching = pagination?.optInt("total", entries?.length() ?: 0) ?: (entries?.length() ?: 0)
                        status.text = if (entries == null || entries.length() == 0) {
                            "इस श्रेणी में कोई भुगतान रिकॉर्ड नहीं है। कुल मिलान रिकॉर्ड: $matching"
                        } else "${statusLabel(filter)} रिकॉर्ड: ${entries.length()} / $matching"
                        if (entries != null) {
                            for (index in 0 until entries.length()) {
                                val entry = entries.optJSONObject(index) ?: continue
                                val id = entry.optInt("id")
                                val role = entry.optString("role")
                                val kind = if (role == "DELIVERY") "Delivery Partner" else "Seller"
                                val card = LinearLayout(this).apply {
                                    orientation = LinearLayout.VERTICAL
                                    setPadding(dp(14), dp(12), dp(14), dp(12))
                                    background = rounded(white, 12)
                                    elevation = dp(1).toFloat()
                                }
                                card.addView(makeText("${entry.optString("full_name")} — $kind", 15, navy, true))
                                card.addView(makeText(
                                    "Tracking: ${entry.optString("tracking_id", "—")}\nरकम: ₹${String.format("%.2f", entry.optLong("amount_paise") / 100.0)}\nस्थिति: ${statusLabel(entry.optString("status"))}\nनोट: ${entry.optString("reference_note", "—")}\nट्रांसफर रेफरेंस: ${entry.optString("settlement_reference", "—")}\nभुगतान दर्ज समय: ${entry.optString("settled_at", "—")}",
                                    14, muted, false
                                ))
                                if (filter == "PENDING") {
                                    val approve = Button(this).apply {
                                        text = "इस रिकॉर्ड को मंजूर करें"
                                        setOnClickListener {
                                            android.app.AlertDialog.Builder(this@MainActivity)
                                                .setTitle("भुगतान रिकॉर्ड मंजूर करें?")
                                                .setMessage("यह केवल ledger entry को मंजूर करेगा। बैंक/UPI से पैसा ट्रांसफर नहीं होगा।")
                                                .setNegativeButton("रद्द करें", null)
                                                .setPositiveButton("मंजूर करें") { _, _ ->
                                                    ApiClient.request(
                                                        "owner/payout-ledger/$id/approval",
                                                        method = "PATCH",
                                                        accessToken = accessToken,
                                                        body = JSONObject()
                                                    ) { approval ->
                                                        approval.fold(
                                                            onSuccess = { loadEntries(filter) },
                                                            onFailure = { error -> status.text = error.message ?: "मंजूरी नहीं हो सकी।" }
                                                        )
                                                    }
                                                }.show()
                                        }
                                    }
                                    card.addView(approve)
                                } else if (filter == "APPROVED") {
                                    val settle = Button(this).apply {
                                        text = "बाहरी भुगतान दर्ज करें"
                                        setOnClickListener {
                                            val transferReference = EditText(this@MainActivity).apply {
                                                hint = "UPI UTR / बैंक ट्रांसफर रेफरेंस"
                                                inputType = InputType.TYPE_CLASS_TEXT
                                                filters = arrayOf(InputFilter.LengthFilter(100))
                                                isSingleLine = true
                                            }
                                            AlertDialog.Builder(this@MainActivity)
                                                .setTitle("वास्तविक भुगतान की पुष्टि")
                                                .setMessage("पहले अपने UPI या बैंक से इस व्यक्ति को ₹${String.format("%.2f", entry.optLong("amount_paise") / 100.0)} भेजें। सफल ट्रांसफर के बाद उसका UTR/रेफरेंस यहाँ दर्ज करें। यह ऐप स्वयं पैसा नहीं भेजता।")
                                                .setView(transferReference)
                                                .setNegativeButton("रद्द करें", null)
                                                .setPositiveButton("भुगतान दर्ज करें") { _, _ ->
                                                    val reference = transferReference.text.toString().trim()
                                                    if (reference.length < 6) {
                                                        status.text = "सही UTR/ट्रांसफर रेफरेंस कम से कम 6 अक्षर का होना चाहिए।"
                                                    } else {
                                                        ApiClient.request(
                                                            "owner/payout-ledger/$id/settlement",
                                                            method = "PATCH",
                                                            accessToken = accessToken,
                                                            body = JSONObject().put("transferReference", reference)
                                                        ) { settlement ->
                                                            settlement.fold(
                                                                onSuccess = { loadEntries("PAID") },
                                                                onFailure = { error -> status.text = error.message ?: "भुगतान दर्ज नहीं हो सका।" }
                                                            )
                                                        }
                                                    }
                                                }.show()
                                        }
                                    }
                                    card.addView(settle)
                                }
                                page.addView(card, itemParams())
                            }
                        }
                        val total = pagination?.optInt("total", entries?.length() ?: 0) ?: (entries?.length() ?: 0)
                        val hasMore = pagination?.optBoolean("hasMore", false) ?: false
                        status.text = if (entries == null || entries.length() == 0) {
                            "इस श्रेणी में कोई भुगतान रिकॉर्ड नहीं है। कुल मिलान रिकॉर्ड: $total"
                        } else "${statusLabel(filter)} रिकॉर्ड: ${selectedOffset + 1}–${selectedOffset + entries.length()} / $total"
                        val pageControls = LinearLayout(this).apply {
                            orientation = LinearLayout.HORIZONTAL
                            gravity = Gravity.CENTER
                        }
                        if (selectedOffset > 0) {
                            pageControls.addView(Button(this).apply {
                                text = "पिछले 100 रिकॉर्ड"
                                setOnClickListener { loadEntries(selectedStatus, (selectedOffset - 100).coerceAtLeast(0)) }
                            }, LinearLayout.LayoutParams(0, dp(48), 1f))
                        }
                        if (hasMore) {
                            pageControls.addView(Button(this).apply {
                                text = "अगले 100 रिकॉर्ड"
                                setOnClickListener { loadEntries(selectedStatus, selectedOffset + 100) }
                            }, LinearLayout.LayoutParams(0, dp(48), 1f))
                        }
                        if (pageControls.childCount > 0) page.addView(pageControls, itemParams())
                    },
                    onFailure = { error -> status.text = error.message ?: "भुगतान रिकॉर्ड लोड नहीं हुए।" }
                )
            }
        }

        val refresh = Button(this).apply {
            text = "रिकॉर्ड Refresh करें"
            setOnClickListener { loadEntries() }
        }
        page.addView(refresh, itemParams())
        val back = Button(this).apply {
            text = "मुख्य पेज पर वापस जाएँ"
            setTextColor(white)
            backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
            setOnClickListener { showHome() }
        }
        page.addView(back, itemParams())
        listOf("PENDING", "APPROVED", "PAID").forEach { filter ->
            val button = Button(this).apply {
                text = when (filter) {
                    "PENDING" -> "लंबित रिकॉर्ड"
                    "APPROVED" -> "मंजूर रिकॉर्ड"
                    else -> "भुगतान हो चुका"
                }
                setOnClickListener { loadEntries(filter) }
            }
            page.addView(button, itemParams())
        }
        val companyRevenue = Button(this).apply {
            text = "NAJAKAT EXPRESS कंपनी की कमाई देखें"
            setOnClickListener { showOwnerCompanyRevenueScreen() }
        }
        page.addView(companyRevenue, itemParams())
        val dashboard = Button(this).apply {
            text = "Owner Dashboard और Reports देखें"
            setOnClickListener { showOwnerDashboardScreen() }
        }
        page.addView(dashboard, itemParams())
        if (accessToken.isNullOrBlank()) status.text = "पहले Owner लॉगिन करें।" else loadEntries()
    }

    private fun showOwnerPaymentRegisterScreen() {
        val scroll = ScrollView(this).apply { setBackgroundColor(backgroundColor); isFillViewport = true }
        val page = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(20), dp(22), dp(20), dp(30)) }
        scroll.addView(page)
        addHeader(page, "Payment Register")
        addContextualHelp(page, "Owner भुगतान रजिस्टर", "Cash और UPI के रिकॉर्ड फ़िल्टर करके देखें। रकम, Tracking ID, स्थिति और लेन-देन संदर्भ का मिलान करें। केवल स्क्रीनशॉट को भुगतान का अंतिम प्रमाण न मानें। यह रजिस्टर रिपोर्ट है; इससे अपने-आप पैसा ट्रांसफर या रिफंड नहीं होता।")
        val status = makeText("भुगतान रिकॉर्ड लोड हो रहे हैं...", 14, muted, false)
        page.addView(status, itemParams())
        val totals = makeText("", 15, navy, true).apply { setPadding(dp(12), dp(12), dp(12), dp(12)); background = rounded(white, 10) }
        page.addView(totals, itemParams())
        val records = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        page.addView(records, itemParams())
        var selectedStatus = ""
        var selectedMethod = ""
        var selectedOffset = 0
        var totalRecords = 0
        val pageInfo = makeText("", 13, muted, false)
        val previous = Button(this).apply { text = "पिछले 100 रिकॉर्ड"; isEnabled = false }
        val next = Button(this).apply { text = "अगले 100 रिकॉर्ड"; isEnabled = false }
        val pageControls = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            addView(previous, LinearLayout.LayoutParams(0, dp(48), 1f).apply { marginEnd = dp(6) })
            addView(next, LinearLayout.LayoutParams(0, dp(48), 1f).apply { marginStart = dp(6) })
        }
        page.addView(pageControls, itemParams())
        page.addView(pageInfo, itemParams())
        fun money(paise: Long): String = String.format("₹%.2f", paise / 100.0)
        fun loadRegister(offset: Int = selectedOffset) {
            selectedOffset = offset
            status.text = "भुगतान रिकॉर्ड लोड हो रहे हैं..."
            records.removeAllViews()
            val query = buildList { if (selectedStatus.isNotBlank()) add("status=$selectedStatus"); if (selectedMethod.isNotBlank()) add("method=$selectedMethod"); add("limit=100"); add("offset=$selectedOffset") }.joinToString("&")
            ApiClient.request("payments/?$query", accessToken = accessToken) { result ->
                result.fold(
                    onSuccess = { response ->
                        val summary = response.optJSONObject("totals") ?: JSONObject()
                        totals.text = "प्राप्त भुगतान: ${money(summary.optLong("paidAmountPaise"))} (${summary.optInt("paidCount")})\n" + "लंबित भुगतान: ${money(summary.optLong("pendingAmountPaise"))} (${summary.optInt("pendingCount")})\n" + "दर्ज रिफंड: ${money(summary.optLong("refundedAmountPaise"))}"
                        val entries = response.optJSONArray("payments")
                        val pagination = response.optJSONObject("pagination")
                        totalRecords = pagination?.optInt("total", entries?.length() ?: 0) ?: (entries?.length() ?: 0)
                        status.text = if (entries == null || entries.length() == 0) "चुने हुए फ़िल्टर में कोई भुगतान रिकॉर्ड नहीं है। कुल रिकॉर्ड: $totalRecords" else "दिखाए गए रिकॉर्ड: ${selectedOffset + 1}–${selectedOffset + entries.length()} / कुल $totalRecords"
                        pageInfo.text = if (totalRecords == 0) "कोई रिकॉर्ड नहीं" else "पेज में अधिकतम 100 रिकॉर्ड"
                        previous.isEnabled = selectedOffset > 0
                        next.isEnabled = pagination?.optBoolean("hasMore", false) ?: (selectedOffset + (entries?.length() ?: 0) < totalRecords)
                        if (entries != null) for (index in 0 until entries.length()) {
                            val entry = entries.optJSONObject(index) ?: continue
                            val card = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(14), dp(12), dp(14), dp(12)); background = rounded(white, 12); elevation = dp(1).toFloat() }
                            card.addView(makeText("Payment #${entry.optLong("id")} — ${entry.optString("trackingId")}", 15, navy, true))
                            card.addView(makeText("रकम: ${money(entry.optLong("amountPaise"))}\nमाध्यम: ${entry.optString("method")}\nस्थिति: ${entry.optString("status")}\nलेन-देन संदर्भ: ${entry.optString("transactionReference", "—")}\nसत्यापन समय: ${entry.optString("verifiedAt", "—")}\nरिकॉर्ड समय: ${entry.optString("createdAt", "—")}", 14, muted, false).apply { setPadding(0, dp(6), 0, 0) })
                            records.addView(card, itemParams())
                        }
                    },
                    onFailure = { error -> status.text = error.message ?: "भुगतान रिकॉर्ड लोड नहीं हुए।"; totals.text = "Backend से भुगतान हिसाब प्राप्त नहीं हो सका।" }
                )
            }
        }
        previous.setOnClickListener { if (selectedOffset >= 100) loadRegister(selectedOffset - 100) }
        next.setOnClickListener { if (selectedOffset + 100 < totalRecords) loadRegister(selectedOffset + 100) }
        page.addView(makeText("स्थिति के अनुसार", 15, navy, true))
        listOf("" to "सभी", "PENDING" to "लंबित", "PAID" to "भुगतान प्राप्त", "FAILED" to "असफल", "REFUNDED" to "रिफंड").forEach { (value, label) -> page.addView(Button(this).apply { text = label; setOnClickListener { selectedStatus = value; loadRegister(0) } }, itemParams()) }
        page.addView(makeText("भुगतान माध्यम", 15, navy, true))
        listOf("" to "सभी माध्यम", "CASH" to "Cash", "UPI" to "UPI").forEach { (value, label) -> page.addView(Button(this).apply { text = label; setOnClickListener { selectedMethod = value; loadRegister(0) } }, itemParams()) }
        page.addView(Button(this).apply { text = "Refresh करें"; setOnClickListener { loadRegister(selectedOffset) } }, itemParams())
        page.addView(makeText("सुरक्षा: यह रिपोर्ट केवल रिकॉर्ड दिखाती है। स्क्रीन से कोई भुगतान, रिफंड या बैंक ट्रांसफर नहीं किया जाता।", 13, muted, false))
        page.addView(Button(this).apply { text = "मुख्य पेज पर वापस जाएँ"; setTextColor(white); backgroundTintList = android.content.res.ColorStateList.valueOf(navy); setOnClickListener { showHome() } }, itemParams())
        setContentView(scroll)
        if (accessToken.isNullOrBlank() || !ApiClient.isConfigured()) status.text = "Owner लॉगिन और Backend HTTPS सर्वर जरूरी है।" else loadRegister()
    }
    private fun showOwnerDailyReportScreen() {
        val scroll = ScrollView(this).apply { setBackgroundColor(backgroundColor); isFillViewport = true }
        val page = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(20), dp(22), dp(20), dp(30)) }
        scroll.addView(page)
        addHeader(page, "NAJAKAT EXPRESS — Daily Business Report")
        val reportDate = android.text.format.DateFormat.format("yyyy-MM-dd", java.util.Date()).toString()
        val status = makeText("आज की रिपोर्ट लोड हो रही है...", 14, muted, false)
        page.addView(status, itemParams())
        val summary = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        page.addView(summary, itemParams())
        fun money(paise: Long): String = String.format("₹%.2f", paise / 100.0)
        fun metric(label: String, value: String) {
            val card = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(14), dp(12), dp(14), dp(12)); background = rounded(white, 12); elevation = dp(1).toFloat() }
            card.addView(makeText(label, 13, muted, false))
            card.addView(makeText(value, 19, navy, true).apply { setPadding(0, dp(5), 0, 0) })
            summary.addView(card, itemParams())
        }
        fun loadReport() {
            status.text = "रिपोर्ट लोड हो रही है..."
            summary.removeAllViews()
            ApiClient.request("owner/daily-report?date=$reportDate", accessToken = accessToken) { result ->
                result.fold(
                    onSuccess = { response ->
                        val report = response.optJSONObject("report") ?: JSONObject()
                        val parcels = report.optJSONObject("parcels") ?: JSONObject()
                        val payments = report.optJSONObject("payments") ?: JSONObject()
                        val commission = report.optJSONObject("companyCommission") ?: JSONObject()
                        val payouts = report.optJSONObject("payouts") ?: JSONObject()
                        val methods = payments.optJSONArray("byMethod")
                        fun received(method: String): Long {
                            if (methods == null) return 0L
                            for (i in 0 until methods.length()) {
                                val row = methods.optJSONObject(i) ?: continue
                                if (row.optString("method") == method) return row.optLong("receivedPaise")
                            }
                            return 0L
                        }
                        metric("रिपोर्ट की तारीख", report.optString("date", reportDate))
                        metric("इस तारीख़ की नई बुकिंग", parcels.optInt("booked").toString())
                        metric("इस तारीख़ डिलीवर हुए पार्सल", parcels.optInt("delivered").toString())
                        metric("Cash से प्राप्त", money(received("CASH")))
                        metric("UPI से प्राप्त", money(received("UPI")))
                        metric("कुल प्राप्त भुगतान", money(payments.optLong("receivedPaise")))
                        metric("लंबित भुगतान", money(payments.optLong("pendingPaise")))
                        metric("दर्ज रिफंड", money(payments.optLong("refundedPaise")))
                        metric("कंपनी कमीशन कुल", money(commission.optLong("totalPaise")))
                        metric("कमीशन सेटल / प्राप्त", money(commission.optLong("settledPaise")))
                        metric("कमीशन बाकी", money(commission.optLong("unsettledPaise")))
                        metric("Seller/Delivery भुगतान लंबित", money(payouts.optLong("pendingPaise")))
                        metric("Seller/Delivery भुगतान मंजूर", money(payouts.optLong("approvedPaise")))
                        metric("Seller/Delivery भुगतान दर्ज सेटल", money(payouts.optLong("paidPaise")))
                        val expenses = report.optJSONObject("expenses") ?: JSONObject()
                        metric("इस तारीख़ का दर्ज खर्च", money(expenses.optLong("amountPaise")))
                        metric("खर्च की प्रविष्टियाँ", expenses.optInt("entryCount").toString())
                        val expenseMethods = expenses.optJSONArray("byMethod")
                        if (expenseMethods != null) {
                            for (i in 0 until expenseMethods.length()) {
                                val row = expenseMethods.optJSONObject(i) ?: continue
                                metric("खर्च — ${row.optString("method")}", money(row.optLong("amountPaise")))
                            }
                        }
                        val net = payments.optLong("receivedPaise") - payments.optLong("refundedPaise") - expenses.optLong("amountPaise")
                        metric("प्राप्त रकम में से रिफंड और खर्च घटाकर", money(net))
                        status.text = "रिपोर्ट तैयार • ${report.optString("generatedAt", "")}"
                    },
                    onFailure = { error -> status.text = error.message ?: "आज की रिपोर्ट लोड नहीं हुई।" }
                )
            }
        }
        page.addView(Button(this).apply {
            text = "नया खर्च दर्ज करें"
            isAllCaps = false
            setOnClickListener { showOwnerExpenseDialog(reportDate) { loadReport() } }
        }, itemParams())
        page.addView(Button(this).apply { text = "रिपोर्ट Refresh करें"; setOnClickListener { loadReport() } }, itemParams())
        page.addView(makeText("ध्यान दें: यह दिन के रिकॉर्ड का सारांश है। बैंक में जमा रकम और वास्तविक खर्च का मिलान अलग से करना होगा। कोई भुगतान या रिफंड इस स्क्रीन से नहीं भेजा जाता।", 13, muted, false), itemParams())
        page.addView(Button(this).apply { text = "मुख्य पेज पर वापस जाएँ"; setTextColor(white); backgroundTintList = android.content.res.ColorStateList.valueOf(navy); setOnClickListener { showHome() } }, itemParams())
        setContentView(scroll)
        if (accessToken.isNullOrBlank() || !ApiClient.isConfigured()) status.text = "Owner लॉगिन और Backend HTTPS सर्वर जरूरी है।" else loadReport()
    }

    private fun showOwnerExpenseDialog(expenseDate: String, onSaved: () -> Unit) {
        val form = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(8), dp(20), 0)
        }
        fun field(hint: String, type: Int = InputType.TYPE_CLASS_TEXT): EditText {
            return EditText(this).apply {
                this.hint = hint
                inputType = type
                maxLines = 1
                form.addView(this, LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT, dp(52)
                ))
            }
        }
        val amount = field("रकम रुपये में (जैसे 150.50)", InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL)
        val description = field("खर्च का विवरण")
        val categories = listOf("FUEL", "PACKAGING", "RENT", "SALARY", "MAINTENANCE", "COMMUNICATION", "GENERAL", "OTHER")
        val categoryLabels = listOf("ईंधन", "पैकिंग", "किराया", "वेतन", "मरम्मत", "फोन / इंटरनेट", "सामान्य", "अन्य")
        val category = Spinner(this).apply {
            adapter = ArrayAdapter(this@MainActivity, android.R.layout.simple_spinner_dropdown_item, categoryLabels)
        }
        form.addView(category, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, dp(48)
        ))
        val methods = listOf("CASH", "UPI", "OTHER")
        val method = Spinner(this).apply {
            adapter = ArrayAdapter(this@MainActivity, android.R.layout.simple_spinner_dropdown_item, listOf("नकद", "UPI", "अन्य"))
        }
        form.addView(method, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, dp(48)
        ))
        val receipt = field("रसीद / संदर्भ नंबर (वैकल्पिक)")
        AlertDialog.Builder(this)
            .setTitle("कंपनी का खर्च दर्ज करें")
            .setMessage("तारीख: $expenseDate — यह केवल खर्च का रिकॉर्ड बनाएगा, कोई पैसा नहीं भेजेगा।")
            .setView(form)
            .setNegativeButton("रद्द करें", null)
            .setPositiveButton("खर्च सेव करें", null)
            .create().also { dialog ->
                dialog.setOnShowListener {
                    dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                        val amountPaise = runCatching {
                            amount.text.toString().trim().toBigDecimal()
                                .movePointRight(2).longValueExact()
                        }.getOrNull()
                        val note = description.text.toString().trim()
                        if (amountPaise == null || amountPaise <= 0L || note.length < 3) {
                            Toast.makeText(this, "सही रकम और कम-से-कम 3 अक्षर का विवरण भरें।", Toast.LENGTH_LONG).show()
                            return@setOnClickListener
                        }
                        val body = JSONObject().apply {
                            put("category", categories[category.selectedItemPosition])
                            put("amountPaise", amountPaise)
                            put("description", note)
                            put("paymentMethod", methods[method.selectedItemPosition])
                            put("expenseDate", expenseDate)
                            if (receipt.text.toString().trim().isNotEmpty()) {
                                put("receiptReference", receipt.text.toString().trim())
                            }
                        }
                        dialog.getButton(AlertDialog.BUTTON_POSITIVE).isEnabled = false
                        ApiClient.request("owner/expenses", method = "POST", accessToken = accessToken, body = body) { result ->
                            result.fold(
                                onSuccess = {
                                    dialog.dismiss()
                                    Toast.makeText(this, "खर्च दर्ज हो गया।", Toast.LENGTH_SHORT).show()
                                    onSaved()
                                },
                                onFailure = { error ->
                                    dialog.getButton(AlertDialog.BUTTON_POSITIVE).isEnabled = true
                                    Toast.makeText(this, error.message ?: "खर्च सेव नहीं हुआ।", Toast.LENGTH_LONG).show()
                                }
                            )
                        }
                    }
                }
                dialog.show()
            }
    }

    private fun showOwnerCompanyRevenueScreen() {
        val scroll = ScrollView(this).apply { setBackgroundColor(backgroundColor); isFillViewport = true }
        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(22), dp(20), dp(30))
        }
        scroll.addView(page)
        addHeader(page, "NAJAKAT EXPRESS — Company Revenue")
        val summary = makeText("कंपनी कमीशन रिकॉर्ड लोड हो रहे हैं...", 15, muted, false)
        page.addView(summary)
        val records = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        page.addView(records)
        val pageSize = 100
        var pageOffset = 0
        var totalRecords = 0
        val pageInfo = makeText("", 13, muted, true)
        val pageControls = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        val previous = Button(this).apply { text = "पिछले 100 रिकॉर्ड"; isEnabled = false }
        val next = Button(this).apply { text = "अगले 100 रिकॉर्ड"; isEnabled = false }
        pageControls.addView(previous, LinearLayout.LayoutParams(0, dp(48), 1f).apply { marginEnd = dp(6) })
        pageControls.addView(next, LinearLayout.LayoutParams(0, dp(48), 1f).apply { marginStart = dp(6) })
        page.addView(pageControls, itemParams())
        page.addView(pageInfo, itemParams())
        setContentView(scroll)

        fun loadRevenue(offset: Int = pageOffset) {
            pageOffset = offset.coerceAtLeast(0)
            summary.text = "कंपनी कमीशन रिकॉर्ड लोड हो रहे हैं..."
            records.removeAllViews()
            ApiClient.request("owner/company-revenue?limit=$pageSize&offset=$pageOffset", accessToken = accessToken) { result ->
                result.fold(
                    onSuccess = { response ->
                        val totals = response.optJSONObject("totals")
                        val entries = response.optJSONArray("entries")
                        val pagination = response.optJSONObject("pagination")
                        val totalPaise = totals?.optLong("totalCommissionPaise") ?: 0L
                        totalRecords = pagination?.optInt("total", totals?.optInt("entryCount") ?: 0)
                            ?: (totals?.optInt("entryCount") ?: 0)
                        summary.text = "कुल दर्ज कंपनी कमीशन: ₹${String.format("%.2f", totalPaise / 100.0)}\nकुल रिकॉर्ड: $totalRecords\nयह दर्ज कमीशन का हिसाब है; इसे बैंक में प्राप्त रकम न समझें।"
                        if (entries == null || entries.length() == 0) {
                            records.addView(makeText("अभी इस पेज पर कंपनी कमीशन का कोई रिकॉर्ड नहीं है।", 14, muted, false))
                        } else {
                            for (index in 0 until entries.length()) {
                                val entry = entries.optJSONObject(index) ?: continue
                                val card = LinearLayout(this).apply {
                                    orientation = LinearLayout.VERTICAL
                                    setPadding(dp(14), dp(12), dp(14), dp(12))
                                    background = rounded(white, 12)
                                    elevation = dp(1).toFloat()
                                }
                                card.addView(makeText("₹${String.format("%.2f", entry.optLong("amount_paise") / 100.0)}", 16, navy, true))
                                card.addView(makeText(
                                    "Tracking: ${entry.optString("tracking_id", "—")}\nस्थिति: ${entry.optString("status")}\nतारीख: ${entry.optString("created_at")}\nनोट: ${entry.optString("reference_note", "—")}",
                                    14, muted, false
                                ))
                                records.addView(card, itemParams())
                            }
                        }
                        pageInfo.text = if (totalRecords == 0) "कोई रिकॉर्ड नहीं" else "दिखाए गए रिकॉर्ड: ${pageOffset + 1}–${pageOffset + (entries?.length() ?: 0)} / $totalRecords"
                        previous.isEnabled = pageOffset > 0
                        next.isEnabled = pagination?.optBoolean("hasMore", false)
                            ?: (pageOffset + (entries?.length() ?: 0) < totalRecords)
                    },
                    onFailure = { error ->
                        summary.text = error.message ?: "कंपनी कमीशन रिकॉर्ड लोड नहीं हुए।"
                        pageInfo.text = ""
                        previous.isEnabled = false
                        next.isEnabled = false
                    }
                )
            }
        }

        previous.setOnClickListener { loadRevenue(pageOffset - pageSize) }
        next.setOnClickListener { if (pageOffset + pageSize < totalRecords) loadRevenue(pageOffset + pageSize) }
        val refresh = Button(this).apply {
            text = "कमीशन रिकॉर्ड Refresh करें"
            setOnClickListener { loadRevenue(0) }
        }
        page.addView(refresh, itemParams())
        val back = Button(this).apply {
            text = "Payout Review पर वापस जाएँ"
            setOnClickListener { showOwnerPayoutReviewScreen() }
        }
        page.addView(back, itemParams())
        if (accessToken.isNullOrBlank()) summary.text = "पहले Owner लॉगिन करें।" else loadRevenue()
    }

    private fun showOwnerOtpScreen() {
        val scroll = ScrollView(this).apply {
            setBackgroundColor(backgroundColor)
            isFillViewport = true
        }
        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(22), dp(20), dp(30))
        }
        scroll.addView(page)
        addHeader(page, "Issue Delivery OTP")
        page.addView(makeText(
            "केवल OUT_FOR_DELIVERY स्थिति वाले सौंपे गए पार्सल के लिए OTP जारी करें। OTP ग्राहक को सुरक्षित रूप से बताएँ।",
            14, muted, false
        ).apply { setPadding(0, dp(16), 0, dp(12)) })
        val tracking = EditText(this).apply {
            hint = "NRK-2026-000001"
            isSingleLine = true
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS
            setPadding(dp(12), dp(12), dp(12), dp(12))
            background = rounded(white, 10)
        }
        page.addView(tracking, itemParams())
        val result = makeText("", 16, navy, true).apply {
            setPadding(dp(10), dp(14), dp(10), dp(14))
            background = rounded(white, 10)
        }
        var issuedOtp = ""
        val copyOtp = Button(this).apply {
            text = "OTP कॉपी करें"
            isEnabled = false
            setTextColor(white)
            backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
            setOnClickListener {
                if (issuedOtp.matches(Regex("^\\d{6}$"))) {
                    val clipboard = getSystemService(CLIPBOARD_SERVICE) as android.content.ClipboardManager
                    clipboard.setPrimaryClip(android.content.ClipData.newPlainText("NAJAKAT EXPRESS Delivery OTP", issuedOtp))
                    result.text = "OTP कॉपी हो गया। इसे केवल सही ग्राहक को सुरक्षित रूप से दें।"
                }
            }
        }
        val issue = Button(this).apply {
            text = "OTP जारी करें"
            setTextColor(white)
            backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
            setOnClickListener {
                val id = tracking.text.toString().trim().uppercase()
                if (!id.matches(Regex("^NRK-\\d{4}-\\d{6}$"))) {
                    result.text = "सही NRK Tracking ID दर्ज करें।"
                    return@setOnClickListener
                }
                this.isEnabled = false
                copyOtp.isEnabled = false
                issuedOtp = ""
                result.text = "OTP जारी किया जा रहा है..."
                ApiClient.request("parcels/$id/delivery-otp", method = "POST", accessToken = accessToken) { response ->
                    this.isEnabled = true
                    response.fold(
                        onSuccess = { json ->
                            issuedOtp = json.optString("otp")
                            copyOtp.isEnabled = issuedOtp.matches(Regex("^\\d{6}$"))
                            val smsStatus = json.optString("smsStatus", "NOT_CONFIGURED")
                            val smsMessage = if (smsStatus == "SUBMITTED") "SMS सेवा ने संदेश स्वीकार कर लिया है; मोबाइल पर पहुँचने की पुष्टि अलग से होगी।" else "SMS अभी नहीं भेजा गया। ग्राहक को OTP सुरक्षित रूप से स्वयं दें।"
                            result.text = "Tracking ID: $id\\nOTP: $issuedOtp\\nसमय सीमा: 10 मिनट\\nSMS स्थिति: $smsStatus\\n$smsMessage\\n\\nमहत्वपूर्ण: नया OTP जारी करने पर पुराना OTP बंद हो जाता है।"
                        },
                        onFailure = { error ->
                            issuedOtp = ""
                            copyOtp.isEnabled = false
                            result.text = error.message ?: "OTP जारी नहीं हुआ।"
                        }
                    )
                }
            }
        }
        page.addView(issue, itemParams())
        page.addView(copyOtp, itemParams())
        page.addView(result, itemParams())
        val back = Button(this).apply {
            text = "मुख्य पेज पर वापस जाएँ"
            setTextColor(white)
            backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
            setOnClickListener { showHome() }
        }
        page.addView(back, itemParams())
        if (accessToken.isNullOrBlank() || !ApiClient.isConfigured()) {
            issue.isEnabled = false
            result.text = "Owner लॉगिन और Backend HTTPS सर्वर जरूरी है।"
        }
        setContentView(scroll)
    }

    private fun showTrackingPage(initialTrackingId: String? = null) {
        val scroll = ScrollView(this).apply {
            setBackgroundColor(backgroundColor)
            isFillViewport = true
        }
        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(22), dp(20), dp(30))
        }
        scroll.addView(page)
        addHeader(page, "Parcel Tracking")
        val customerOnlyTracking = BuildConfig.APP_ROLE == "customer"
        page.addView(makeText(
            if (customerOnlyTracking) "अपनी बुकिंग से बनाया गया सुरक्षित 43-character Tracking Token दर्ज करें।" else "NRK Tracking ID या सुरक्षित Public Tracking Token दर्ज करें",
            17, navy, true
        ).apply {
            setPadding(0, dp(22), 0, dp(10))
        })
        val trackingInput = EditText(this).apply {
            hint = if (customerOnlyTracking) "सुरक्षित Tracking Token (43 अक्षर)" else "NRK-2026-000001 या 43-character token"
            isSingleLine = true
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
            filters = arrayOf(InputFilter.LengthFilter(43))
            setPadding(dp(12), dp(12), dp(12), dp(12))
            background = rounded(white, 10)
        }
        initialTrackingId?.takeIf { it.isNotBlank() }?.let { trackingInput.setText(it) }
        page.addView(trackingInput, itemParams())
        val secureQrImage = ImageView(this).apply {
            visibility = View.GONE
            adjustViewBounds = true
            scaleType = ImageView.ScaleType.FIT_CENTER
            contentDescription = "NAJAKAT EXPRESS secure parcel tracking QR"
            setPadding(dp(12), dp(12), dp(12), dp(12))
            background = rounded(white, 10)
        }
        page.addView(secureQrImage, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, dp(300)
        ))
        val resultText = makeText("Tracking जानकारी देखने के लिए Tracking ID दर्ज करें।", 14, muted, false).apply {
            setPadding(dp(12), dp(16), dp(12), dp(16))
            background = rounded(white, 10)
        }
        val trackButton = Button(this).apply {
            text = "पार्सल की स्थिति देखें"
            setTextColor(white)
            backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
        }
        trackButton.setOnClickListener {
            val enteredTrackingValue = trackingInput.text.toString().trim()
            val isLegacyTrackingId = enteredTrackingValue.uppercase().matches(Regex("^NRK-\\d{4}-\\d{6}$"))
            val isSecureToken = enteredTrackingValue.matches(Regex("^[A-Za-z0-9_-]{43}$"))
            if ((customerOnlyTracking && !isSecureToken) || (!customerOnlyTracking && !isLegacyTrackingId && !isSecureToken)) {
                resultText.text = if (customerOnlyTracking) {
                    "Customer सुरक्षा के लिए केवल 43-character सुरक्षित Tracking Token स्वीकार है। Booking History में सुरक्षित Tracking लिंक बनाएँ / साझा करें।"
                } else {
                    "कृपया सही NRK Tracking ID या पूरा 43-character Public Tracking Token दर्ज करें।"
                }
                return@setOnClickListener
            }
            val trackingPath = if (isSecureToken) {
                "parcels/track/token/$enteredTrackingValue"
            } else {
                "parcels/track/${enteredTrackingValue.uppercase()}"
            }
            trackButton.isEnabled = false
            resultText.text = "जानकारी प्राप्त की जा रही है..."
            ApiClient.request(trackingPath) { response ->
                trackButton.isEnabled = true
                resultText.text = response.fold(
                    onSuccess = { json ->
                        val parcel = json.optJSONObject("parcel")
                        if (parcel == null) {
                            "Tracking जानकारी उपलब्ध नहीं है।"
                        } else {
                            val status = parcel.optString("status")
                            val statusHindi = when (status) {
                                "BOOKED" -> "बुकिंग दर्ज हो गई है"
                                "PICKUP_ASSIGNED" -> "Delivery Partner को Pickup सौंपा गया है"
                                "PICKED_UP" -> "पार्सल Pickup हो चुका है"
                                "HUB_RECEIVED" -> "पार्सल हब पर पहुँच गया है"
                                "OUT_FOR_DELIVERY" -> "पार्सल डिलीवरी के लिए निकल चुका है"
                                "DELIVERED" -> "पार्सल सफलतापूर्वक डिलीवर हो गया है"
                                "CANCELLED" -> "बुकिंग रद्द कर दी गई है"
                                "RETURNED" -> "पार्सल वापस किया जा रहा है"
                                "QUOTE_PENDING" -> "अंतिम कीमत की पुष्टि बाकी है"
                                else -> status.replace("_", " ")
                            }
                            val lines = mutableListOf(
                                "Tracking ID: ${parcel.optString("tracking_id")}",
                                "पार्सल की स्थिति: $statusHindi",
                                "सामान: ${parcel.optString("item_category", "जानकारी उपलब्ध नहीं")}",
                                "बुकिंग तारीख: ${parcel.optString("created_at")}"
                            )
                            val deliveredAt = parcel.optString("delivered_at")
                            if (deliveredAt.isNotBlank() && deliveredAt != "null") {
                                lines.add("डिलीवरी तारीख: $deliveredAt")
                            }
                            lines.add("")
                            lines.add("पार्सल की गतिविधियाँ:")
                            val events = json.optJSONArray("events")
                            var eventCount = 0
                            if (events != null) {
                                for (index in 0 until events.length()) {
                                    val event = events.optJSONObject(index) ?: continue
                                    eventCount++
                                    val eventHindi = when (event.optString("event_type")) {
                                        "PICKED_UP" -> "Pickup पूरा हुआ"
                                        "HUB_RECEIVED" -> "हब पर प्राप्त हुआ"
                                        "OUT_FOR_DELIVERY" -> "डिलीवरी के लिए रवाना"
                                        "DELIVERED" -> "डिलीवरी पूरी हुई"
                                        else -> event.optString("event_type").replace("_", " ")
                                    }
                                    lines.add("• $eventHindi")
                                    val description = event.optString("description")
                                    if (description.isNotBlank()) lines.add("  $description")
                                    val location = event.optString("location")
                                    if (location.isNotBlank() && location != "null") lines.add("  स्थान: $location")
                                    val time = event.optString("created_at")
                                    if (time.isNotBlank()) lines.add("  समय: $time")
                                }
                            }
                            if (eventCount == 0) lines.add("अभी तक कोई नई गतिविधि दर्ज नहीं हुई है।")
                            lines.joinToString("\n")
                        }
                    },
                    onFailure = { error -> error.message ?: "अभी Tracking जानकारी नहीं मिल सकी।" }
                )
            }
        }
        page.addView(trackButton, itemParams())
        val scanTrackingQrButton = Button(this).apply {
            text = "सुरक्षित Tracking QR स्कैन करें"
            setTextColor(white)
            backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
        }
        scanTrackingQrButton.setOnClickListener {
            val options = GmsBarcodeScannerOptions.Builder()
                .setBarcodeFormats(Barcode.FORMAT_QR_CODE)
                .enableAutoZoom()
                .build()
            GmsBarcodeScanning.getClient(this@MainActivity, options)
                .startScan()
                .addOnSuccessListener { barcode ->
                    val scanned = barcode.rawValue?.trim().orEmpty()
                    if (!scanned.matches(Regex("^[A-Za-z0-9_-]{43}$"))) {
                        showMessage("यह सुरक्षित NAJAKAT EXPRESS Tracking QR नहीं है।")
                    } else {
                        trackingInput.setText(scanned)
                        trackButton.performClick()
                    }
                }
                .addOnFailureListener { error ->
                    showMessage(error.message ?: "QR स्कैनर शुरू नहीं हो सका।")
                }
        }
        page.addView(scanTrackingQrButton, itemParams())

        var latestIssuedTrackingToken: String? = null
        var latestIssuedTrackingId: String? = null
        val copyTrackingTokenButton = Button(this).apply {
            text = "सुरक्षित Token कॉपी करें"
            setTextColor(white)
            backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
            visibility = View.GONE
            setOnClickListener {
                val token = latestIssuedTrackingToken
                val currentTrackingId = trackingInput.text.toString().trim().uppercase()
                if (token.isNullOrBlank() || latestIssuedTrackingId != currentTrackingId) {
                    showMessage("इस Tracking ID के लिए पहले नया सुरक्षित Tracking Token जारी करें।")
                } else {
                    val clipboard = getSystemService(CLIPBOARD_SERVICE) as android.content.ClipboardManager
                    clipboard.setPrimaryClip(android.content.ClipData.newPlainText("NAJAKAT EXPRESS Tracking Token", token))
                    showMessage("सुरक्षित Tracking Token कॉपी हो गया। इसे केवल सही प्राप्तकर्ता से साझा करें।")
                }
            }
        }
        val shareTrackingTokenButton = Button(this).apply {
            text = "सुरक्षित Token साझा करें"
            setTextColor(white)
            backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
            visibility = View.GONE
            setOnClickListener {
                val token = latestIssuedTrackingToken
                val currentTrackingId = trackingInput.text.toString().trim().uppercase()
                if (token.isNullOrBlank() || latestIssuedTrackingId != currentTrackingId) {
                    showMessage("इस Tracking ID के लिए पहले नया सुरक्षित Tracking Token जारी करें।")
                } else {
                    val shareText = "NAJAKAT EXPRESS सुरक्षित पार्सल Tracking\\nTracking ID: ${trackingInput.text.toString().trim().uppercase()}\\nसुरक्षित Tracking Token: $token\\n\\nइस Token को केवल सही पार्सल प्राप्तकर्ता के साथ साझा करें।"
                    val sendIntent = android.content.Intent(android.content.Intent.ACTION_SEND).apply {
                        type = "text/plain"
                        putExtra(android.content.Intent.EXTRA_TEXT, shareText)
                    }
                    startActivity(android.content.Intent.createChooser(sendIntent, "सुरक्षित Tracking साझा करें"))
                }
            }
        }
        val canIssueSecureToken = BuildConfig.APP_ROLE.lowercase() in setOf("owner", "customer", "seller")
        val secureTokenButton = Button(this).apply {
            text = "नया सुरक्षित Tracking Token जारी करें"
            setTextColor(white)
            backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
            isEnabled = canIssueSecureToken && !accessToken.isNullOrBlank() && ApiClient.isConfigured()
        }
        secureTokenButton.setOnClickListener {
            val trackingId = trackingInput.text.toString().trim().uppercase()
            if (!trackingId.matches(Regex("^NRK-\\d{4}-\\d{6}$"))) {
                resultText.text = "सुरक्षित Token जारी करने के लिए पहले सही NRK Tracking ID दर्ज करें।"
                return@setOnClickListener
            }
            android.app.AlertDialog.Builder(this@MainActivity)
                .setTitle("नया सुरक्षित Token जारी करें?")
                .setMessage("इस पार्सल का पुराना Public Tracking Token बंद हो जाएगा। नया Token केवल एक बार दिखेगा। क्या आप जारी रखना चाहते हैं?")
                .setNegativeButton("रद्द करें", null)
                .setPositiveButton("जारी करें") { _, _ ->
                    secureTokenButton.isEnabled = false
                    latestIssuedTrackingToken = null
                    latestIssuedTrackingId = null
                    copyTrackingTokenButton.visibility = View.GONE
                    shareTrackingTokenButton.visibility = View.GONE
                    secureQrImage.visibility = View.GONE
                    resultText.text = "सुरक्षित Tracking Token जारी किया जा रहा है..."
                    ApiClient.request(
                        "parcels/$trackingId/tracking-token",
                        method = "POST",
                        accessToken = accessToken
                    ) { response ->
                        secureTokenButton.isEnabled = true
                        var issuedToken: String? = null
                        resultText.text = response.fold(
                            onSuccess = { json ->
                                val token = json.optString("publicTrackingToken")
                                if (token.isBlank()) {
                                    "सर्वर ने सुरक्षित Token नहीं लौटाया।"
                                } else {
                                    issuedToken = token
                                    latestIssuedTrackingToken = token
                                    latestIssuedTrackingId = trackingId
                                    copyTrackingTokenButton.visibility = View.VISIBLE
                                    shareTrackingTokenButton.visibility = View.VISIBLE
                                    "नया सुरक्षित Tracking Token (इसे सुरक्षित रखें):\n$token\n\nनीचे QR भी दिया गया है। QR में यही निजी Token है; इसे केवल पार्सल प्राप्तकर्ता से साझा करें। इसे स्कैन करने के लिए NAJAKAT EXPRESS ऐप का Tracking QR स्कैन विकल्प इस्तेमाल करें। पुराना Token अब काम नहीं करेगा।"
                                }
                            },
                            onFailure = { error -> error.message ?: "सुरक्षित Token जारी नहीं हो सका।" }
                        )
                        issuedToken?.let { token ->
                            runCatching { createSecureTrackingQr(token) }
                                .onSuccess { bitmap ->
                                    secureQrImage.setImageBitmap(bitmap)
                                    secureQrImage.visibility = View.VISIBLE
                                }
                                .onFailure { secureQrImage.visibility = View.GONE }
                        }
                        resultText.setTextIsSelectable(true)
                    }
                }
                .show()
        }
        if (canIssueSecureToken) page.addView(secureTokenButton, itemParams())
        if (canIssueSecureToken) page.addView(copyTrackingTokenButton, itemParams())
        if (canIssueSecureToken) page.addView(shareTrackingTokenButton, itemParams())
        page.addView(resultText, itemParams())
        val backButton = Button(this).apply {
            text = "मुख्य पेज पर वापस जाएँ"
            setTextColor(white)
            backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
            setOnClickListener { showHome() }
        }
        page.addView(backButton, itemParams())
        setContentView(scroll)
    }

    private fun showOwnerPackingReviewScreen() {
        val scroll = ScrollView(this).apply { setBackgroundColor(backgroundColor); isFillViewport = true }
        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(22), dp(20), dp(30))
        }
        scroll.addView(page)
        addHeader(page, "Packing Weight Review")
        val status = makeText("वजन के अंतर वाले पार्सल लोड हो रहे हैं...", 14, muted, false)
        page.addView(status, itemParams())
        val list = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        page.addView(list, itemParams())

        fun loadReviews() {
            list.removeAllViews()
            status.text = "लंबित जाँच लोड हो रही है..."
            ApiClient.request(
                "owner/packing-reviews?status=PENDING&limit=100&offset=0",
                accessToken = accessToken
            ) { result ->
                result.fold(
                    onSuccess = { response ->
                        val entries = response.optJSONArray("packingReviews")
                        if (entries == null || entries.length() == 0) {
                            status.text = "अभी वजन की कोई लंबित जाँच नहीं है।"
                        } else {
                            status.text = "लंबित वजन जाँच: ${entries.length()}"
                            for (index in 0 until entries.length()) {
                                val entry = entries.optJSONObject(index) ?: continue
                                val trackingId = entry.optString("tracking_id")
                                val booked = entry.optDouble("booked_weight_kg")
                                val actual = entry.optDouble("actual_weight_kg")
                                val card = LinearLayout(this).apply {
                                    orientation = LinearLayout.VERTICAL
                                    setPadding(dp(14), dp(14), dp(14), dp(14))
                                    background = rounded(white, 12)
                                    elevation = dp(1).toFloat()
                                }
                                card.addView(makeText(trackingId, 16, navy, true))
                                card.addView(makeText(
                                    "Seller: ${entry.optString("seller_name")}\nबुकिंग वजन: %.2f kg\nवास्तविक वजन: %.2f kg\nअंतर: %.2f kg\nपार्सल स्थिति: ${entry.optString("parcel_status")}\nमाप: ${entry.optDouble("length_cm")} × ${entry.optDouble("width_cm")} × ${entry.optDouble("height_cm")} cm".format(booked, actual, actual - booked),
                                    14, muted, false
                                ).apply { setPadding(0, dp(8), 0, dp(8)) })
                                val decision = Button(this).apply {
                                    text = "Owner जाँच का निर्णय दर्ज करें"
                                    setOnClickListener {
                                        val note = EditText(this@MainActivity).apply {
                                            hint = "जाँच का कारण / टिप्पणी (कम से कम 5 अक्षर)"
                                            minLines = 2
                                            setPadding(dp(10), dp(8), dp(10), dp(8))
                                        }
                                        var selected = "REVIEWED"
                                        val choices = android.widget.RadioGroup(this@MainActivity).apply {
                                            orientation = android.widget.RadioGroup.VERTICAL
                                            addView(android.widget.RadioButton(this@MainActivity).apply {
                                                text = "जाँच पूरी — REVIEWED"
                                                isChecked = true
                                                setOnCheckedChangeListener { _, checked -> if (checked) selected = "REVIEWED" }
                                            })
                                            addView(android.widget.RadioButton(this@MainActivity).apply {
                                                text = "Seller से दोबारा जाँच करवाएँ"
                                                setOnCheckedChangeListener { _, checked -> if (checked) selected = "RECHECK_REQUIRED" }
                                            })
                                        }
                                        val dialogContent = LinearLayout(this@MainActivity).apply {
                                            orientation = LinearLayout.VERTICAL
                                            setPadding(dp(18), dp(8), dp(18), dp(4))
                                            addView(choices)
                                            addView(note, itemParams())
                                            addView(makeText("इस निर्णय से कीमत या बुकिंग वजन नहीं बदलेगा।", 13, muted, false))
                                        }
                                        val dialog = AlertDialog.Builder(this@MainActivity)
                                            .setTitle("Owner जाँच — $trackingId")
                                            .setView(dialogContent)
                                            .setNegativeButton("रद्द करें", null)
                                            .setPositiveButton("निर्णय सुरक्षित करें", null)
                                            .create()
                                        dialog.setOnShowListener {
                                            dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                                                val comment = note.text.toString().trim()
                                                if (comment.length < 5) {
                                                    note.error = "कम से कम 5 अक्षर लिखें"
                                                    return@setOnClickListener
                                                }
                                                val button = dialog.getButton(AlertDialog.BUTTON_POSITIVE)
                                                button.isEnabled = false
                                                ApiClient.request(
                                                    "owner/parcels/$trackingId/packing-review",
                                                    method = "PATCH",
                                                    accessToken = accessToken,
                                                    body = JSONObject().put("status", selected).put("note", comment)
                                                ) { saved ->
                                                    saved.fold(
                                                        onSuccess = {
                                                            dialog.dismiss()
                                                            loadReviews()
                                                        },
                                                        onFailure = { error ->
                                                            button.isEnabled = true
                                                            status.text = error.message ?: "Owner का निर्णय सुरक्षित नहीं हुआ।"
                                                        }
                                                    )
                                                }
                                            }
                                        }
                                        dialog.show()
                                    }
                                }
                                card.addView(decision, itemParams())
                                list.addView(card, itemParams())
                            }
                        }
                    },
                    onFailure = { error ->
                        status.text = error.message ?: "वजन जाँच सूची लोड नहीं हुई।"
                    }
                )
            }
        }

        val refresh = Button(this).apply {
            text = "जाँच सूची Refresh करें"
            setOnClickListener { loadReviews() }
        }
        page.addView(refresh, itemParams())
        val back = Button(this).apply {
            text = "मुख्य पेज पर वापस जाएँ"
            setTextColor(white)
            backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
            setOnClickListener { showHome() }
        }
        page.addView(back, itemParams())
        setContentView(scroll)
        if (accessToken.isNullOrBlank() || !ApiClient.isConfigured()) {
            status.text = "Owner लॉगिन और Backend HTTPS सर्वर जरूरी है।"
            refresh.isEnabled = false
        } else loadReviews()
    }

    private fun showOwnerActivityLogScreen() {
        val scroll = ScrollView(this).apply { setBackgroundColor(backgroundColor); isFillViewport = true }
        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(22), dp(20), dp(30))
        }
        scroll.addView(page)
        addHeader(page, "Owner Activity Log")
        val status = makeText("प्रशासनिक गतिविधियों का रिकॉर्ड लोड हो रहा है...", 14, muted, false)
        page.addView(status, itemParams())
        val list = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        page.addView(list, itemParams())

        val actionFilter = EditText(this).apply {
            hint = "Action नाम से खोजें (जैसे LOGIN)"
            setSingleLine(true)
            textSize = 14f
        }
        page.addView(actionFilter, itemParams())
        var appliedActionFilter = ""
        val filterButtons = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
        }
        val applyFilter = Button(this).apply { text = "Filter लागू करें" }
        val clearFilter = Button(this).apply { text = "Filter हटाएँ" }
        filterButtons.addView(applyFilter, LinearLayout.LayoutParams(0, dp(48), 1f).apply { marginEnd = dp(6) })
        filterButtons.addView(clearFilter, LinearLayout.LayoutParams(0, dp(48), 1f).apply { marginStart = dp(6) })
        page.addView(filterButtons, itemParams())

        val pageSize = 25
        var currentOffset = 0
        var totalEntries = 0
        val pageInfo = makeText("", 13, muted, false)
        val previous = Button(this).apply { text = "पिछला पेज"; isEnabled = false }
        val next = Button(this).apply { text = "अगला पेज"; isEnabled = false }
        val navigation = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            addView(previous, LinearLayout.LayoutParams(0, dp(48), 1f).apply { marginEnd = dp(6) })
            addView(next, LinearLayout.LayoutParams(0, dp(48), 1f).apply { marginStart = dp(6) })
        }
        page.addView(navigation, itemParams())
        page.addView(pageInfo, itemParams())

        fun loadLogs() {
            list.removeAllViews()
            status.text = "गतिविधियाँ लोड हो रही हैं..."
            previous.isEnabled = false
            next.isEnabled = false
            val encodedAction = if (appliedActionFilter.isBlank()) "" else
                "&action=" + java.net.URLEncoder.encode(appliedActionFilter, "UTF-8")
            ApiClient.request(
                "owner/audit-logs?limit=$pageSize&offset=$currentOffset$encodedAction",
                accessToken = accessToken
            ) { result ->
                result.fold(
                    onSuccess = { response ->
                        val logs = response.optJSONArray("auditLogs")
                        val pagination = response.optJSONObject("pagination")
                        totalEntries = pagination?.optInt("total", logs?.length() ?: 0) ?: (logs?.length() ?: 0)
                        if (logs == null || logs.length() == 0) {
                            status.text = if (currentOffset == 0) "अभी कोई गतिविधि रिकॉर्ड उपलब्ध नहीं है।" else "इस पेज पर कोई रिकॉर्ड नहीं है।"
                            pageInfo.text = ""
                        } else {
                            status.text = "कुल रिकॉर्ड: $totalEntries"
                            pageInfo.text = "दिखाए जा रहे हैं: ${currentOffset + 1}–${currentOffset + logs.length()} / $totalEntries"
                            for (i in 0 until logs.length()) {
                                val entry = logs.optJSONObject(i) ?: continue
                                val details = entry.optJSONObject("details")
                                val detailsText = details?.toString() ?: "अतिरिक्त विवरण उपलब्ध नहीं"
                                val card = LinearLayout(this).apply {
                                    orientation = LinearLayout.VERTICAL
                                    setPadding(dp(13), dp(11), dp(13), dp(11))
                                    background = rounded(white, 10)
                                }
                                card.addView(makeText(entry.optString("action", "UNKNOWN_ACTION"), 15, navy, true))
                                card.addView(makeText(
                                    "समय: ${entry.optString("createdAt", "—")}\nउपयोगकर्ता ID: ${entry.optString("actorUserId", "—")}\nविषय: ${entry.optString("entityType", "—")} / ${entry.optString("entityId", "—")}\nविवरण: $detailsText",
                                    12, muted, false
                                ).apply { setPadding(0, dp(6), 0, 0) })
                                list.addView(card, itemParams())
                            }
                        }
                        previous.isEnabled = currentOffset > 0
                        next.isEnabled = currentOffset + (logs?.length() ?: 0) < totalEntries
                    },
                    onFailure = { error ->
                        status.text = error.message ?: "गतिविधि रिकॉर्ड नहीं खुल सका।"
                        pageInfo.text = ""
                    }
                )
            }
        }

        applyFilter.setOnClickListener {
            appliedActionFilter = actionFilter.text.toString().trim()
            currentOffset = 0
            loadLogs()
        }
        clearFilter.setOnClickListener {
            actionFilter.setText("")
            appliedActionFilter = ""
            currentOffset = 0
            loadLogs()
        }
        previous.setOnClickListener {
            if (currentOffset >= pageSize) {
                currentOffset -= pageSize
                loadLogs()
            }
        }
        next.setOnClickListener {
            if (currentOffset + pageSize < totalEntries) {
                currentOffset += pageSize
                loadLogs()
            }
        }
        page.addView(Button(this).apply {
            text = "Refresh करें"
            setOnClickListener { currentOffset = 0; loadLogs() }
        }, itemParams())
        page.addView(Button(this).apply {
            text = "मुख्य पेज पर वापस जाएँ"
            setTextColor(white)
            backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
            setOnClickListener { showHome() }
        }, itemParams())
        setContentView(scroll)
        if (accessToken.isNullOrBlank()) {
            status.text = "Owner लॉगिन जरूरी है।"
        } else loadLogs()
    }


    private fun showOwnerRefundReviewScreen() {
        val scroll = ScrollView(this).apply { setBackgroundColor(backgroundColor); isFillViewport = true }
        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(22), dp(20), dp(30))
        }
        scroll.addView(page)
        addHeader(page, "Refund Review")
        val status = makeText("लंबित अनुरोध लोड हो रहे हैं...", 14, muted, false)
        page.addView(status, itemParams())
        val list = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        page.addView(list, itemParams())
        page.addView(Button(this).apply {
            text = "मुख्य पेज पर वापस जाएँ"
            setTextColor(white)
            backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
            setOnClickListener { showHome() }
        }, itemParams())
        setContentView(scroll)

        fun loadRefunds() {
            list.removeAllViews()
            status.text = "लंबित रिफंड अनुरोध लोड हो रहे हैं..."
            ApiClient.request("payments/refunds/pending", accessToken = accessToken) { result ->
                result.fold(
                    onSuccess = { response ->
                        val refunds = response.optJSONArray("refunds")
                        if (refunds == null || refunds.length() == 0) {
                            status.text = "अभी कोई लंबित रिफंड अनुरोध नहीं है।"
                            return@fold
                        }
                        status.text = "Owner समीक्षा के लिए लंबित अनुरोध: ${refunds.length()}"
                        for (i in 0 until refunds.length()) {
                            val refund = refunds.optJSONObject(i) ?: continue
                            val id = refund.optLong("id")
                            val card = LinearLayout(this).apply {
                                orientation = LinearLayout.VERTICAL
                                setPadding(dp(14), dp(12), dp(14), dp(12))
                                background = rounded(white, 12)
                            }
                            card.addView(makeText(
                                "Refund #$id — ${refund.optString("trackingId")}",
                                16, navy, true
                            ))
                            card.addView(makeText(
                                "रकम: ₹${String.format("%.2f", refund.optLong("amountPaise") / 100.0)}\n" +
                                "भुगतान तरीका: ${refund.optString("paymentMethod")}\n" +
                                "कारण: ${refund.optString("reason")}\n" +
                                "ग्राहक ID: ${refund.optString("customerId")}\n" +
                                "लेन-देन संदर्भ: ${refund.optString("transactionReference", "—")}\n" +
                                "अनुरोध समय: ${refund.optString("createdAt")}",
                                13, muted, false
                            ).apply { setPadding(0, dp(7), 0, dp(8)) })
                            val actions = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
                            val approve = Button(this).apply {
                                text = "मंजूरी की पुष्टि करें"
                                setOnClickListener {
                                    AlertDialog.Builder(this@MainActivity)
                                        .setTitle("रिफंड मंजूरी की पुष्टि")
                                        .setMessage(
                                            "₹${String.format("%.2f", refund.optLong("amountPaise") / 100.0)} का रिफंड अनुरोध मंजूर करने का निर्णय रिकॉर्ड होगा। इससे अपने-आप ग्राहक को पैसा वापस नहीं जाएगा। क्या आप मंजूर करना चाहते हैं?"
                                        )
                                        .setNegativeButton("अभी नहीं", null)
                                        .setPositiveButton("हाँ, निर्णय रिकॉर्ड करें") { _, _ ->
                                            reviewRefund(id, "APPROVE", "") { loadRefunds() }
                                        }
                                        .show()
                                }
                            }
                            val reject = Button(this).apply {
                                text = "अस्वीकार करें"
                                setOnClickListener {
                                    val reason = EditText(this@MainActivity).apply {
                                        hint = "अस्वीकार करने का कारण (कम से कम 4 अक्षर)"
                                        minLines = 2
                                    }
                                    AlertDialog.Builder(this@MainActivity)
                                        .setTitle("रिफंड अनुरोध अस्वीकार करें")
                                        .setView(reason)
                                        .setNegativeButton("वापस", null)
                                        .setPositiveButton("अस्वीकार करें") { _, _ ->
                                            val note = reason.text.toString().trim()
                                            if (note.length < 4) {
                                                Toast.makeText(this@MainActivity, "कृपया कारण लिखें।", Toast.LENGTH_LONG).show()
                                            } else reviewRefund(id, "REJECT", note) { loadRefunds() }
                                        }
                                        .show()
                                }
                            }
                            actions.addView(approve, LinearLayout.LayoutParams(0, dp(48), 1f).apply { marginEnd = dp(5) })
                            actions.addView(reject, LinearLayout.LayoutParams(0, dp(48), 1f).apply { marginStart = dp(5) })
                            card.addView(actions)
                            list.addView(card, itemParams())
                        }
                    },
                    onFailure = { error ->
                        status.text = error.message ?: "रिफंड अनुरोध लोड नहीं हो सके।"
                    }
                )
            }
        }
        page.addView(Button(this).apply {
            text = "रिफंड सूची Refresh करें"
            setOnClickListener { loadRefunds() }
        }, itemParams())
        loadRefunds()
    }

    private fun reviewRefund(refundId: Long, decision: String, note: String, onComplete: () -> Unit) {
        val body = JSONObject().apply {
            put("decision", decision)
            put("note", note)
        }
        ApiClient.request(
            "payments/refunds/$refundId/review",
            method = "POST",
            accessToken = accessToken,
            body = body
        ) { result ->
            result.fold(
                onSuccess = { response ->
                    Toast.makeText(
                        this,
                        response.optString("message", "निर्णय रिकॉर्ड हो गया।"),
                        Toast.LENGTH_LONG
                    ).show()
                    onComplete()
                },
                onFailure = { error ->
                    AlertDialog.Builder(this)
                        .setTitle("निर्णय सेव नहीं हुआ")
                        .setMessage(error.message ?: "कृपया दोबारा कोशिश करें।")
                        .setPositiveButton("ठीक है", null)
                        .show()
                }
            )
        }
    }

    private fun showOwnerDeliveryPartnersScreen() {
        val scroll = ScrollView(this).apply { setBackgroundColor(backgroundColor); isFillViewport = true }
        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(22), dp(20), dp(30))
        }
        scroll.addView(page)
        addHeader(page, "Approved Delivery Partners")
        val area = EditText(this).apply {
            hint = "सेवा क्षेत्र, जैसे Kasba (खाली छोड़ें = सभी)"
            isSingleLine = true
            setPadding(dp(12), dp(10), dp(12), dp(10))
            background = rounded(white, 10)
        }
        page.addView(area, itemParams())
        val status = makeText("मंजूर Delivery Partner की सूची लोड करें।", 14, muted, false)
        page.addView(status, itemParams())
        val list = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        page.addView(list, itemParams())

        val pageSize = 20
        var currentOffset = 0
        var totalPartners = 0
        val previous = Button(this).apply { text = "पिछला पेज"; isEnabled = false }
        val next = Button(this).apply { text = "अगला पेज"; isEnabled = false }
        val pageInfo = makeText("", 13, muted, false)
        val navigation = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            addView(previous, LinearLayout.LayoutParams(0, dp(48), 1f).apply { marginEnd = dp(6) })
            addView(next, LinearLayout.LayoutParams(0, dp(48), 1f).apply { marginStart = dp(6) })
        }
        page.addView(navigation, itemParams())
        page.addView(pageInfo, itemParams())

        fun loadPartners() {
            list.removeAllViews()
            status.text = "सूची लोड हो रही है..."
            previous.isEnabled = false
            next.isEnabled = false
            val serviceArea = area.text.toString().trim()
            val queryParts = mutableListOf("limit=$pageSize", "offset=$currentOffset")
            if (serviceArea.isNotBlank()) {
                queryParts.add("serviceArea=" + java.net.URLEncoder.encode(serviceArea, "UTF-8"))
            }
            ApiClient.request("owner-operations/delivery-partners?${queryParts.joinToString("&")}", accessToken = accessToken) { result ->
                result.fold(
                    onSuccess = { response ->
                        val partners = response.optJSONArray("deliveryPartners")
                        val pagination = response.optJSONObject("pagination")
                        totalPartners = pagination?.optInt("total", partners?.length() ?: 0) ?: (partners?.length() ?: 0)
                        val hasMore = pagination?.optBoolean("hasMore", false) ?: false
                        if (partners == null || partners.length() == 0) {
                            status.text = if (currentOffset == 0) "इस सेवा क्षेत्र में कोई सक्रिय और मंजूर Delivery Partner नहीं मिला।" else "इस पेज पर कोई Partner नहीं मिला।"
                        } else {
                            val firstNumber = currentOffset + 1
                            val lastNumber = currentOffset + partners.length()
                            status.text = "कुल सक्रिय और मंजूर Partner: $totalPartners"
                            pageInfo.text = "दिखाए जा रहे हैं: $firstNumber–$lastNumber / $totalPartners"
                            for (i in 0 until partners.length()) {
                                val partner = partners.optJSONObject(i) ?: continue
                                val card = LinearLayout(this).apply {
                                    orientation = LinearLayout.VERTICAL
                                    setPadding(dp(14), dp(12), dp(14), dp(12))
                                    background = rounded(white, 12)
                                }
                                card.addView(makeText(partner.optString("full_name"), 16, navy, true))
                                card.addView(makeText(
                                    "मोबाइल: ${partner.optString("phone")}\nवाहन: ${partner.optString("vehicle_type")}\nवाहन नंबर: ${partner.optString("vehicle_number")}\nसेवा क्षेत्र: ${partner.optString("service_area")}\nसक्रिय पार्सल: ${partner.optInt("active_parcels")}",
                                    14, muted, false
                                ).apply { setPadding(0, dp(7), 0, 0) })
                                list.addView(card, itemParams())
                            }
                        }
                        previous.isEnabled = currentOffset > 0
                        next.isEnabled = hasMore
                    },
                    onFailure = { error ->
                        status.text = error.message ?: "सूची नहीं लोड हो सकी।"
                        pageInfo.text = ""
                    }
                )
            }
        }

        previous.setOnClickListener {
            if (currentOffset >= pageSize) {
                currentOffset -= pageSize
                loadPartners()
            }
        }
        next.setOnClickListener {
            if (currentOffset + pageSize < totalPartners) {
                currentOffset += pageSize
                loadPartners()
            }
        }
        val refresh = Button(this).apply {
            text = "सूची Refresh करें"
            setOnClickListener { currentOffset = 0; loadPartners() }
        }
        area.setOnEditorActionListener { _, _, _ ->
            currentOffset = 0
            loadPartners()
            true
        }
        page.addView(refresh, itemParams())
        val back = Button(this).apply {
            text = "मुख्य पेज पर वापस जाएँ"
            setTextColor(white)
            backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
            setOnClickListener { showHome() }
        }
        page.addView(back, itemParams())
        setContentView(scroll)
        if (accessToken.isNullOrBlank()) status.text = "Owner लॉगिन जरूरी है।" else loadPartners()
    }

    private fun showOwnerParcelFinanceScreen(trackingId: String) {
        val scroll = ScrollView(this).apply { setBackgroundColor(backgroundColor); isFillViewport = true }
        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(22), dp(20), dp(30))
        }
        scroll.addView(page)
        addHeader(page, "Parcel Financial Summary")
        val status = makeText("भुगतान और कमाई का विवरण लोड हो रहा है...", 14, muted, false)
        page.addView(status, itemParams())
        val details = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        page.addView(details, itemParams())
        val back = Button(this).apply {
            text = "पार्सल सूची पर वापस जाएँ"
            setTextColor(white)
            backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
            setOnClickListener { showOwnerParcelsScreen() }
        }
        page.addView(back, itemParams())
        setContentView(scroll)
        if (accessToken.isNullOrBlank()) {
            status.text = "Owner लॉगिन जरूरी है।"
            return
        }
        ApiClient.request(
            "owner-operations/parcels/$trackingId/financial-summary",
            accessToken = accessToken
        ) { result ->
            result.fold(
                onSuccess = { response ->
                    val parcel = response.optJSONObject("parcel")
                    if (parcel == null) {
                        status.text = "वित्तीय विवरण उपलब्ध नहीं है।"
                    } else {
                        status.text = "Tracking ID: $trackingId"
                        details.addView(makeText(
                            "अंतिम कीमत: ₹${String.format("%.2f", parcel.optLong("finalAmountPaise") / 100.0)}\nभुगतान तरीका: ${parcel.optString("paymentMethod")}\nभुगतान स्थिति: ${parcel.optString("paymentStatus")}",
                            15, navy, true
                        ).apply { setPadding(dp(12), dp(12), dp(12), dp(12)); background = rounded(white, 10) })
                        val payments = response.optJSONArray("payments")
                        details.addView(makeText("भुगतान रिकॉर्ड", 16, navy, true).apply { setPadding(0, dp(14), 0, dp(6)) })
                        if (payments == null || payments.length() == 0) {
                            details.addView(makeText("अभी कोई भुगतान रिकॉर्ड नहीं है।", 14, muted, false))
                        } else {
                            for (i in 0 until payments.length()) {
                                val payment = payments.optJSONObject(i) ?: continue
                                details.addView(makeText(
                                    "रकम: ₹${String.format("%.2f", payment.optLong("amount_paise") / 100.0)}\nतरीका: ${payment.optString("method")}\nस्थिति: ${payment.optString("status")}\nसंदर्भ: ${payment.optString("transaction_reference", "—")}",
                                    14, muted, false
                                ).apply { setPadding(dp(10), dp(9), dp(10), dp(9)); background = rounded(white, 8) })
                            }
                        }
                        val ledger = response.optJSONArray("earningsLedger")
                        details.addView(makeText("कमाई और कंपनी कमीशन", 16, navy, true).apply { setPadding(0, dp(14), 0, dp(6)) })
                        if (ledger == null || ledger.length() == 0) {
                            details.addView(makeText("अभी कोई कमाई या कमीशन रिकॉर्ड नहीं है।", 14, muted, false))
                        } else {
                            for (i in 0 until ledger.length()) {
                                val entry = ledger.optJSONObject(i) ?: continue
                                details.addView(makeText(
                                    "${entry.optString("entry_type")} — ${entry.optString("status")}\nकुल: ₹${String.format("%.2f", entry.optLong("amount_paise") / 100.0)} (रिकॉर्ड: ${entry.optInt("entries")})",
                                    14, muted, false
                                ).apply { setPadding(dp(10), dp(9), dp(10), dp(9)); background = rounded(white, 8) })
                            }
                        }
                        details.addView(makeText(
                            response.optString("note"),
                            12, muted, false
                        ).apply { setPadding(0, dp(12), 0, 0) })
                    }
                },
                onFailure = { error -> status.text = error.message ?: "वित्तीय विवरण नहीं मिल सका।" }
            )
        }
    }

    private fun addHeader(page: LinearLayout, title: String) {
        val header = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(dp(18), dp(25), dp(18), dp(25))
            background = rounded(navy, 18)
        }

        header.addView(
            makeText("♛", 35, gold, true, Gravity.CENTER)
        )

        header.addView(
            makeText("ROYAL NI", 24, white, true, Gravity.CENTER)
        )

        header.addView(
            makeText("NAJAKAT EXPRESS", 17, gold, true, Gravity.CENTER)
        )

        header.addView(
            makeText(title, 22, white, true, Gravity.CENTER).apply {
                setPadding(0, dp(14), 0, dp(5))
            }
        )

        page.addView(
            header,
            LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            )
        )
    }

    private fun showSoundPreviewScreen() {
        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(18), dp(20), dp(28))
            setBackgroundColor(backgroundColor)
        }
        val scroll = ScrollView(this).apply { addView(page) }
        addHeader(page, "NAJAKAT EXPRESS धुनें")
        page.addView(makeText("हर बटन दबाकर अलग धुन सुनें। आवाज़ सुनने के लिए फोन का मीडिया वॉल्यूम बढ़ाएँ।", 14, muted, false).apply {
            setPadding(0, dp(10), 0, dp(14))
        })

        val sounds = listOf(
            "ग्राहक की धुन" to NajakatSoundPreview.SoundKind.CUSTOMER,
            "Seller की धुन" to NajakatSoundPreview.SoundKind.SELLER,
            "Delivery Partner की धुन" to NajakatSoundPreview.SoundKind.DELIVERY_PARTNER,
            "कार बुकिंग की धुन" to NajakatSoundPreview.SoundKind.VEHICLE,
            "Owner की धुन" to NajakatSoundPreview.SoundKind.OWNER,
            "भुगतान की धुन" to NajakatSoundPreview.SoundKind.PAYMENT,
            "नए ऑर्डर की धुन" to NajakatSoundPreview.SoundKind.NEW_ORDER,
            "सहायता / शिकायत की धुन" to NajakatSoundPreview.SoundKind.SUPPORT_ALERT
        )
        sounds.forEach { (label, kind) ->
            page.addView(Button(this).apply {
                text = "▶  $label सुनें"
                setOnClickListener { NajakatSoundPreview.play(kind) }
            }, itemParams())
        }
        page.addView(Button(this).apply {
            text = "धुन रोकें"
            setOnClickListener { NajakatSoundPreview.stop() }
        }, itemParams())
        page.addView(Button(this).apply {
            text = "वापस जाएँ"
            setOnClickListener {
                NajakatSoundPreview.stop()
                showHome()
            }
        }, itemParams())
        setContentView(scroll)
    }

    private fun makeText(
        value: String,
        size: Int,
        color: Int,
        bold: Boolean,
        gravityValue: Int = Gravity.START
    ): TextView {
        return TextView(this).apply {
            text = value
            textSize = size.toFloat()
            setTextColor(color)
            gravity = gravityValue

            if (bold) {
                setTypeface(typeface, Typeface.BOLD)
            }
        }
    }

    private fun rounded(color: Int, radius: Int): GradientDrawable {
        return GradientDrawable().apply {
            setColor(color)
            cornerRadius = dp(radius).toFloat()
        }
    }

    private fun itemParams(): LinearLayout.LayoutParams {
        return LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        ).apply {
            bottomMargin = dp(10)
        }
    }

    private fun dp(value: Int): Int {
        return (value * resources.displayMetrics.density).toInt()
    }
}