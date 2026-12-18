
        
            
package com.najakat.express

import android.app.Activity
import android.app.AlertDialog
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.text.InputFilter
import android.text.InputType
import android.widget.EditText
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.ArrayAdapter
import android.widget.Spinner
import android.widget.TextView
import org.json.JSONObject

class MainActivity : Activity() {

    private val navy = Color.rgb(15, 31, 58)
    private val gold = Color.rgb(205, 166, 74)
    private val white = Color.WHITE
    private val backgroundColor = Color.rgb(246, 247, 250)
    private val muted = Color.rgb(105, 112, 125)
    private var accessToken: String? = null

    private data class MenuItem(
        val title: String,
        val description: String,
        val details: String
    )

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = navy
        window.navigationBarColor = navy
        accessToken = TokenStore.read(this)
        val token = accessToken
        if (token.isNullOrBlank()) {
            showLoginScreen()
        } else {
            ApiClient.request("auth/me", accessToken = token) { result ->
                val authenticatedRole = result.getOrNull()
                    ?.optJSONObject("user")
                    ?.optString("role")
                    ?.lowercase()
                val expectedRole = BuildConfig.APP_ROLE.lowercase()
                if (result.isSuccess && authenticatedRole == expectedRole) {
                    showHome()
                } else {
                    accessToken = null
                    TokenStore.clear(this)
                    showLoginScreen()
                }
            }
        }
    }

    private fun getMenu(role: String): List<MenuItem> {
        return when (role.lowercase()) {
            "owner" -> listOf(
                MenuItem(
                    "Parcel Management",
                    "कंपनी के सभी पार्सल का प्रबंधन।",
                    "यहाँ पार्सल की सूची, NRK Tracking ID, बुकिंग स्थिति, रद्दीकरण और शिकायतों का प्रबंधन होगा।"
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
                    "Delivery Management",
                    "Delivery Partner और कार्यों का प्रबंधन।",
                    "यहाँ Delivery Partner की जानकारी, सौंपे गए पार्सल, डिलीवरी स्थिति और OTP पुष्टि का प्रबंधन होगा।"
                ),
                MenuItem(
                    "Assign Delivery Parcels",
                    "NRK पार्सल को मंजूर Delivery Partner को सौंपें।",
                    "Owner पार्सल की Tracking ID डालकर सक्रिय और मंजूर Delivery Partner चुन सकता है।"
                ),
                MenuItem(
                    "Issue Delivery OTP",
                    "ग्राहक को देने के लिए सुरक्षित OTP जारी करें।",
                    "डिलीवरी पार्टनर के पार्सल के लिए Owner यहाँ एक बार उपयोग होने वाला OTP जारी करेगा।"
                ),
                MenuItem(
                    "Payments & Reports",
                    "Cash, UPI, कमीशन और भुगतान का हिसाब।",
                    "यहाँ Cash और UPI भुगतान, कंपनी कमीशन, Seller भुगतान, Delivery Partner की कमाई और रिपोर्ट दिखाई जाएगी।"
                ),
                MenuItem(
                    "Seller & Delivery Payouts",
                    "Seller और Delivery Partner के भुगतान मंजूर करें।",
                    "Pending payout जाँचें, मंजूर करें और वास्तविक बैंक/UPI भुगतान के बाद Reference दर्ज करें।"
                ),
                MenuItem(
                    "Pricing & Commission Settings",
                    "पार्सल की कीमत और कंपनी कमीशन की व्यवस्था।",
                    "यहाँ बेस चार्ज, दूरी, वजन, हैंडलिंग, पैकिंग और कमीशन की दरें Owner तय करेगा। AI की सुझाई कीमत और Owner की कीमत अलग दर्ज होंगी। अंतिम मंजूरी के बाद ही ग्राहक को कीमत दिखाई जाएगी। अभी सुरक्षित Backend API तैयार है; ऐप का लाइव सर्वर कनेक्शन अगला चरण है।"
                ),
                MenuItem(
                    "Customer Support",
                    "ग्राहकों और Partners की शिकायतें देखें।",
                    "शिकायतों की सूची, जाँच और समाधान की स्थिति Owner यहाँ अपडेट करेगा।"
                ),
                MenuItem(
                    "Owner AI Manager",
                    "Owner के लिए अलग AI प्रबंधन सुविधा।",
                    "यह सुविधा केवल Owner के लिए होगी। महत्वपूर्ण कार्रवाई से पहले आपकी पुष्टि ली जाएगी और गतिविधियों का रिकॉर्ड रखा जाएगा।"
                )
            )

            "seller" -> listOf(
                MenuItem(
                    "Seller Registration",
                    "दुकान या घर से रजिस्ट्रेशन।",
                    "Seller अपनी दुकान या घर का पता दर्ज कर सकता है। रजिस्ट्रेशन Owner की जाँच और मंजूरी के बाद सक्रिय होगा।"
                ),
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
                    "Parcel Tracking",
                    "NRK Tracking ID से स्थिति देखें।",
                    "हर पार्सल की स्थिति Tracking ID से देखी जा सकेगी।"
                ),
                MenuItem(
                    "My Parcel History",
                    "अपनी सभी बुकिंग और भुगतान की स्थिति देखें।",
                    "यहाँ आपकी अपनी बुकिंग, Tracking ID, पार्सल स्थिति, ग्राहक से प्राप्त भुगतान और वास्तविक Seller payout अलग-अलग दिखेंगे।"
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
                ),
                MenuItem(
                    "Help & Support",
                    "समस्या या शिकायत दर्ज करें।",
                    "अपने पार्सल या भुगतान से जुड़ी शिकायत दर्ज करें और उसकी स्थिति देखें।"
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
                    "Payment",
                    "Cash और UPI भुगतान।",
                    "भुगतान के लिए Cash और UPI विकल्प रखे जाएँगे।"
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
                "यह प्रारंभिक ऐप संस्करण है। वास्तविक बुकिंग, लाइव रिकॉर्ड, भुगतान और सर्वर सुविधाएँ Backend जुड़ने के बाद काम करेंगी।",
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
                TokenStore.clear(this@MainActivity)
                showLoginScreen()
            }
        }
        page.addView(logoutButton, itemParams())

        setContentView(scroll)
    }

    private fun showDetail(item: MenuItem) {
        if (BuildConfig.APP_ROLE == "owner" && item.title == "Customer Support") {
            showSupportScreen(ownerMode = true)
            return
        }
        if (item.title == "Help & Support") {
            showSupportScreen(ownerMode = false)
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
        if (BuildConfig.APP_ROLE == "seller" && item.title == "Seller Tutor") {
            showSellerTutorScreen()
            return
        }
        if (item.title == "Parcel Tracking") {
            showTrackingPage()
            return
        }
        if (BuildConfig.APP_ROLE in setOf("customer", "seller") &&
            item.title in setOf("Book a Parcel", "Parcel Booking")) {
            showBookingScreen()
            return
        }
        if (BuildConfig.APP_ROLE == "seller" && item.title in setOf("My Parcel History", "Payments")) {
            showSellerParcelHistoryScreen()
            return
        }
        if (BuildConfig.APP_ROLE == "customer" &&
            item.title in setOf("Booking History", "Pickup & Delivery")) {
            showCustomerBookingHistoryScreen()
            return
        }
        if (BuildConfig.APP_ROLE == "delivery" &&
            item.title in setOf("My Delivery Tasks", "Pickup Verification", "Hub Scanning", "Delivery Verification")) {
            showDeliveryTasks()
            return
        }
        if (BuildConfig.APP_ROLE == "delivery" && item.title == "Delivery History") {
            showDeliveryFinanceScreen(showHistory = true)
            return
        }
        if (BuildConfig.APP_ROLE == "delivery" && item.title == "My Earnings") {
            showDeliveryFinanceScreen(showHistory = false)
            return
        }
        if (BuildConfig.APP_ROLE == "owner" && item.title == "Assign Delivery Parcels") {
            showOwnerAssignmentScreen()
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
        if (BuildConfig.APP_ROLE == "owner" && item.title == "Parcel Management") {
            showOwnerParcelsScreen()
            return
        }
        if (BuildConfig.APP_ROLE == "owner" && item.title == "Payments & Reports") {
            showOwnerDashboardScreen()
            return
        }
        if (BuildConfig.APP_ROLE == "owner" && item.title == "Seller & Delivery Payouts") {
            showOwnerPayoutScreen()
            return
        }
        if (BuildConfig.APP_ROLE == "owner" &&
            (item.title == "Seller Management" || item.title == "Delivery Management")) {
            showApprovalScreen(item.title == "Seller Management")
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
                "नोट: यह जानकारी वाला प्रारंभिक पेज है। वास्तविक डेटा और काम करने वाली सुविधाएँ Backend जुड़ने के बाद जोड़ी जाएँगी।",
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



    private fun showSellerPackingScreen() {
        val scroll = ScrollView(this).apply {
            setBackgroundColor(backgroundColor)
            isFillViewport = true
        }
        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(22), dp(20), dp(28))
        }
        scroll.addView(page)
        addHeader(page, "Packing & Weight")
        page.addView(makeText(
            "पार्सल पैकिंग जाँच और वजन कैलकुलेटर",
            18, navy, true
        ).apply { setPadding(0, dp(16), 0, dp(8)) })
        page.addView(makeText(
            "यह Seller के लिए तैयारी का टूल है। यहाँ कोई डिलीवरी शुल्क तय या भुगतान नहीं होता। अंतिम वजन हब पर जाँचा जाएगा और कीमत Owner की मंजूर दर से तय होगी।",
            14, muted, false
        ).apply { setPadding(0, 0, 0, dp(14)) })

        val weightInput = EditText(this).apply {
            hint = "वास्तविक वजन किलो में (जैसे 2.5)"
            inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL
            setSingleLine(true)
            textSize = 16f
            setPadding(dp(12), dp(12), dp(12), dp(12))
            background = rounded(white, 10)
        }
        page.addView(weightInput, itemParams())
        val result = makeText(
            "वजन भरकर जाँचें दबाएँ।",
            15, navy, true
        ).apply { setPadding(dp(4), dp(10), dp(4), dp(14)) }
        val calculate = Button(this).apply {
            text = "वजन जाँचें"
            setTextColor(white)
            backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
            setOnClickListener {
                val entered = weightInput.text.toString().trim().toDoubleOrNull()
                if (entered == null || entered <= 0.0 || entered > 1000.0) {
                    result.text = "कृपया 0 से अधिक और 1000 किलो तक का सही वजन दर्ज करें।"
                    result.setTextColor(Color.RED)
                } else {
                    result.text = "आपका दर्ज वजन: %.3f kg\nहब पर वास्तविक वजन दोबारा जाँचा जाएगा। अभी कोई शुल्क इस कैलकुलेटर से नहीं निकाला जाता।".format(java.util.Locale.US, entered)
                    result.setTextColor(navy)
                }
            }
        }
        page.addView(calculate, itemParams())
        page.addView(result)

        page.addView(makeText("पैकिंग की जाँच सूची", 17, navy, true).apply {
            setPadding(0, dp(10), 0, dp(8))
        })
        val checks = listOf(
            "मजबूत डिब्बा/उचित पैकिंग चुनी है।",
            "अंदर सामान हिलने से रोकने के लिए कुशन/भराव लगाया है।",
            "नाजुक या तरल सामान सुरक्षित सील किया है।",
            "डिब्बा सभी तरफ से अच्छी तरह बंद है।",
            "पुराने लेबल हटाकर सही पता/लेबल लगाया है।",
            "सामान लॉन्च की अनुमत गैर-नाशवान श्रेणी में है।",
            "सामान का विवरण और वजन सही दर्ज किया है।"
        )
        checks.forEach { label ->
            val check = android.widget.CheckBox(this).apply {
                text = label
                textSize = 14f
                setTextColor(navy)
                setPadding(dp(4), dp(5), dp(4), dp(5))
            }
            page.addView(check, itemParams())
        }
        page.addView(makeText(
            "स्वीकार न करें: दूध, दही, पनीर, ताजे फल-सब्जियाँ, मांस, मछली, अंडे, आइसक्रीम या पका हुआ ताजा भोजन। प्रतिबंधित, खतरनाक या अवैध सामान भी न भेजें।",
            14, Color.rgb(160, 55, 45), true
        ).apply { setPadding(dp(4), dp(12), dp(4), dp(16)) })
        val back = Button(this).apply {
            text = "मुख्य पेज पर वापस जाएँ"
            setTextColor(white)
            backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
            setOnClickListener { showHome() }
        }
        page.addView(back, itemParams())
        setContentView(scroll)
    }

    private fun showSellerTutorScreen() {
        val lessons = listOf(
            "1. Seller App और रजिस्ट्रेशन" to "अपना सही नाम, मोबाइल नंबर और व्यवसाय का नाम भरें। घर से व्यवसाय चलाते हैं तो घर का सही Pickup पता दें। आवेदन जमा होने के बाद Owner आपकी जानकारी और क्षेत्र की जाँच करेगा। मंजूरी मिलने से पहले Seller अकाउंट सक्रिय नहीं होगा।",
            "2. सामान की सही जानकारी" to "हर पार्सल के लिए सही सामान श्रेणी, नाम, विवरण, रंग/मॉडल जहाँ लागू हो और वास्तविक वजन लिखें। गलत वजन या गलत विवरण न दें। प्रतिबंधित, खतरनाक, अवैध और खराब होने वाले सामान की बुकिंग न करें। इस लॉन्च में दूध, दही, पनीर, ताजे फल-सब्जी, मांस-मछली-अंडा, आइसक्रीम और पका हुआ ताजा खाना स्वीकार नहीं है।",
            "3. पैकिंग कैसे करें" to "मजबूत डिब्बा या उचित पैकिंग सामग्री चुनें। सामान को खाली जगह में हिलने न दें। तरल या नाजुक सामान को सुरक्षित सील करें। पुराने शिपिंग लेबल हटाएँ और Tracking ID/लेबल साफ दिखाई देने दें। खराब या खुली पैकिंग वाला पार्सल Pickup के लिए न दें।",
            "4. Parcel Booking" to "भेजने वाले और पाने वाले का सही नाम व मोबाइल नंबर, Pickup और Delivery का पूरा पता, दोनों PIN Code, सेवा क्षेत्र, सामान का विवरण, वजन और Cash/UPI भुगतान विकल्प ध्यान से भरें। ग्राहक से पता और फोन नंबर दोबारा जाँच लें। बुकिंग अनुरोध भेजने के बाद NRK Tracking ID सुरक्षित रखें।",
            "5. Pickup और Hub प्रक्रिया" to "Pickup की तारीख/समय के लिए ऐप में दिखाई गई जानकारी का पालन करें। पार्सल Delivery Partner को देते समय Tracking ID मिलाएँ। हब पर वजन और पैकेज की स्थिति जाँची जा सकती है। वजन या पैकिंग में अंतर हो तो सही जानकारी दर्ज होने तक पार्सल आगे न बढ़ाएँ।",
            "6. Tracking और ग्राहक से व्यवहार" to "NRK Tracking ID से पार्सल की स्थिति देखें। ग्राहक को केवल सही और सत्यापित जानकारी दें। OTP ग्राहक स्वयं Delivery Partner को बताए; OTP किसी अनजान व्यक्ति या चैट समूह में साझा न करें। डिलीवरी पूरी होने से पहले ग्राहक को Delivered न बताएँ।",
            "7. भुगतान, कमीशन और सहायता" to "ग्राहक का कुल भुगतान, कंपनी कमीशन और आपका Seller payout अलग-अलग चीजें हैं। ऐप/Owner द्वारा दर्ज वास्तविक payout स्थिति ही मानें। UPI भुगतान को केवल स्क्रीनशॉट देखकर Paid न मानें। भुगतान विवाद, नुकसान, गलत पता या शिकायत होने पर Owner/कंपनी सहायता से संपर्क करें; ग्राहक से अलग से अनधिकृत रकम न लें।"
        )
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
        page.addView(makeText(
            "NAJAKAT EXPRESS Seller प्रशिक्षण • लगभग 30–45 मिनट",
            14, muted, false
        ).apply { setPadding(0, dp(14), 0, dp(12)) })
        page.addView(makeText(
            "नीचे दिए गए पाठ क्रम से पढ़ें। हर चरण पूरा करने के बाद अगला चरण पढ़ें। यह अभी हिंदी टेक्स्ट प्रशिक्षण है; आवाज़ वाला प्रशिक्षण बाद में जोड़ा जाएगा।",
            14, navy, false
        ).apply { setPadding(0, 0, 0, dp(14)) })
        lessons.forEach { (heading, explanation) ->
            val card = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(dp(15), dp(14), dp(15), dp(14))
                background = rounded(white, 12)
                elevation = dp(1).toFloat()
            }
            card.addView(makeText(heading, 16, navy, true))
            card.addView(makeText(explanation, 14, muted, false).apply {
                setPadding(0, dp(8), 0, 0)
            })
            page.addView(card, itemParams())
        }
        page.addView(makeText(
            "याद रखें: सही जानकारी, सुरक्षित पैकिंग और ग्राहक की गोपनीयता सबसे जरूरी है। किसी भी संदेह में बुकिंग आगे बढ़ाने से पहले Owner से पूछें।",
            14, navy, true
        ).apply { setPadding(dp(4), dp(8), dp(4), dp(16)) })
        val back = Button(this).apply {
            text = "मुख्य पेज पर वापस जाएँ"
            setTextColor(white)
            backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
            setOnClickListener { showHome() }
        }
        page.addView(back, itemParams())
        setContentView(scroll)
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
                "आप इस ऐप से Seller या Delivery Partner का आवेदन जमा कर सकते हैं। अकाउंट Owner की जाँच और मंजूरी के बाद ही सक्रिय होगा।",
                14, muted, false
            ).apply { setPadding(0, dp(14), 0, dp(12)) })
        }

        page.addView(
            makeText(
                if (register) "अपनी सही जानकारी भरें।" else "मोबाइल नंबर और पासवर्ड से सुरक्षित लॉगिन करें।",
                15, muted, false
            ).apply { setPadding(0, dp(18), 0, dp(12)) }
        )

        val fields = linkedMapOf<String, EditText>()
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
                    inputType = InputType.TYPE_CLASS_PHONE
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

        // Initial launch coverage: Amour, Jalalgarh, Kasba and Purnia city only.
        val serviceAreaCodes = listOf(
            "AMOUR", "JALALGARH", "KASBA", "PURNIA_EAST"
        )
        val serviceAreaLabels = listOf(
            "अमौर (Amour)", "जलालगढ़ (Jalalgarh)", "कसबा (Kasba)",
            "पूर्णिया पूर्व (Purnia East)"
        )
        fun addServiceAreaPicker() {
            addField("serviceArea", "पिकअप / कार्य क्षेत्र का प्रखंड चुनें")
            fields["serviceArea"]?.apply {
                isFocusable = false
                isFocusableInTouchMode = false
                isClickable = true
                setOnClickListener {
                    android.app.AlertDialog.Builder(this@MainActivity)
                        .setTitle("पूर्णिया जिले का प्रखंड चुनें")
                        .setItems(serviceAreaLabels.toTypedArray()) { _, selected ->
                            setText(serviceAreaLabels[selected])
                        }
                        .setNegativeButton("रद्द करें", null)
                        .show()
                }
            }
        }
        fun selectedServiceAreaCode(): String {
            val selectedLabel = fields["serviceArea"]?.text?.toString()?.trim().orEmpty()
            val selectedIndex = serviceAreaLabels.indexOf(selectedLabel)
            return serviceAreaCodes.getOrNull(selectedIndex).orEmpty()
        }

        if (register) {
            addField("fullName", "पूरा नाम")
        }
        addField("phone", "10 अंकों का मोबाइल नंबर")
        addField("password", if (role == "owner") "आपका पासवर्ड (OTP नहीं; कम से कम 8 अक्षर)" else "पासवर्ड (कम से कम 8 अक्षर)", true)

        if (register && role == "seller") {
            addField("businessName", "दुकान / घर के व्यवसाय का नाम")
            addField("pickupAddress", "पूरा Pickup पता")
            addServiceAreaPicker()
        } else if (register && role == "delivery") {
            addField("vehicleType", "वाहन प्रकार चुनें")
            fields["vehicleType"]?.apply {
                isFocusable = false
                isClickable = true
                setOnClickListener {
                    val vehicleOptions = arrayOf(
                        "दो पहिया वाहन — TWO_WHEELER",
                        "तीन पहिया वाहन — THREE_WHEELER",
                        "चार पहिया वाहन — FOUR_WHEELER"
                    )
                    android.app.AlertDialog.Builder(this@MainActivity)
                        .setTitle("वाहन प्रकार चुनें")
                        .setItems(vehicleOptions) { _, selected ->
                            val values = arrayOf("TWO_WHEELER", "THREE_WHEELER", "FOUR_WHEELER")
                            setText(values[selected])
                        }
                        .setNegativeButton("रद्द करें", null)
                        .show()
                }
            }
            addField("vehicleNumber", "वाहन नंबर (वैकल्पिक)")
            addServiceAreaPicker()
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
            val fullName = fields["fullName"]?.text?.toString()?.trim().orEmpty()
            if (!phone.matches(Regex("^[6-9]\\d{9}$")) || password.length < 8) {
                status.text = "सही 10 अंकों का मोबाइल नंबर और कम से कम 8 अक्षर का पासवर्ड दर्ज करें। यह OTP नहीं है।"
                return@setOnClickListener
            }
            if (register && fullName.length < 2) {
                status.text = "कृपया अपना पूरा नाम कम से कम 2 अक्षरों में दर्ज करें।"
                return@setOnClickListener
            }
            if (register && role == "seller") {
                val businessName = fields["businessName"]?.text?.toString()?.trim().orEmpty()
                val pickupAddress = fields["pickupAddress"]?.text?.toString()?.trim().orEmpty()
                if (businessName.length < 2 || pickupAddress.length < 8 || selectedServiceAreaCode().isBlank()) {
                    status.text = "व्यवसाय का नाम, कम से कम 8 अक्षरों का Pickup पता और सेवा क्षेत्र भरें।"
                    return@setOnClickListener
                }
            }
            if (register && role == "delivery") {
                val vehicleType = fields["vehicleType"]?.text?.toString()?.trim()?.uppercase().orEmpty()
                val serviceArea = fields["serviceArea"]?.text?.toString()?.trim().orEmpty()
                if (vehicleType !in setOf("TWO_WHEELER", "THREE_WHEELER", "FOUR_WHEELER") || selectedServiceAreaCode().isBlank()) {
                    status.text = "वाहन प्रकार TWO_WHEELER, THREE_WHEELER या FOUR_WHEELER में से चुनें और सेवा क्षेत्र भरें।"
                    return@setOnClickListener
                }
            }

            val payload = JSONObject().put("phone", phone).put("password", password)
            if (register) {
                payload.put("fullName", fullName)
                if (role == "seller") {
                    payload.put("businessName", fields["businessName"]?.text?.toString()?.trim().orEmpty())
                    payload.put("pickupAddress", fields["pickupAddress"]?.text?.toString()?.trim().orEmpty())
                    payload.put("serviceArea", selectedServiceAreaCode())
                } else if (role == "delivery") {
                    payload.put("vehicleType", fields["vehicleType"]?.text?.toString()?.trim()?.uppercase().orEmpty())
                    val vehicleNumber = fields["vehicleNumber"]?.text?.toString()?.trim().orEmpty()
                    if (vehicleNumber.isNotBlank()) payload.put("vehicleNumber", vehicleNumber)
                    payload.put("serviceArea", selectedServiceAreaCode())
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
                                    TokenStore.save(this@MainActivity, accessToken!!)
                                    showHome()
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

        if (!register && role in setOf("seller", "delivery")) {
            val checkApproval = Button(this).apply {
                text = "मेरे आवेदन की स्थिति देखें"
                setTextColor(navy)
                backgroundTintList = android.content.res.ColorStateList.valueOf(gold)
                setOnClickListener {
                    val statusPhone = fields["phone"]?.text?.toString()?.trim().orEmpty()
                    val statusPassword = fields["password"]?.text?.toString().orEmpty()
                    if (!statusPhone.matches(Regex("^[6-9]\\d{9}$")) || statusPassword.length < 8) {
                        status.text = "पहले अपना सही मोबाइल नंबर और पासवर्ड भरें।"
                    } else {
                        isEnabled = false
                        status.text = "आवेदन की स्थिति देखी जा रही है..."
                        ApiClient.request(
                            "auth/approval-status",
                            method = "POST",
                            body = JSONObject().put("phone", statusPhone).put("password", statusPassword)
                        ) { result ->
                            isEnabled = true
                            result.fold(
                                onSuccess = { response ->
                                    val approval = response.optString("approvalStatus")
                                    val message = when (approval) {
                                        "PENDING" -> "आपका आवेदन अभी जाँच में है।\n\nमाँगी गई जानकारी: ${response.optString("requestedInformation").takeIf { it.isNotBlank() && it != "null" } ?: "अभी कोई अतिरिक्त जानकारी नहीं माँगी गई है।"}"
                                        "APPROVED" -> "आपका आवेदन मंजूर हो गया है। अब आप लॉगिन कर सकते हैं।"
                                        "REJECTED" -> "आपका आवेदन स्वीकार नहीं हुआ। कृपया NAJAKAT EXPRESS Owner से संपर्क करें।"
                                        "SUSPENDED" -> "आपका खाता फिलहाल निलंबित है। कृपया NAJAKAT EXPRESS Owner से संपर्क करें।"
                                        else -> "आवेदन की स्थिति उपलब्ध नहीं है।"
                                    }
                                    status.text = message
                                    android.app.AlertDialog.Builder(this@MainActivity)
                                        .setTitle("आवेदन की स्थिति")
                                        .setMessage(message)
                                        .setPositiveButton("ठीक है", null)
                                        .show()
                                },
                                onFailure = { error ->
                                    status.text = error.message ?: "आवेदन की स्थिति नहीं मिल सकी।"
                                }
                            )
                        }
                    }
                }
            }
            page.addView(checkApproval, itemParams())
        }

        if (role in setOf("customer", "seller", "delivery")) {
            val switchButton = Button(this).apply {
                text = if (register) "पहले से अकाउंट है? लॉगिन करें" else "नया रजिस्ट्रेशन करें"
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
                page.removeViews(3, (page.childCount - 3).coerceAtLeast(0))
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
                                    "व्यवसाय: ${applicant.optString("business_name")}\nPickup पता: ${applicant.optString("pickup_address")}"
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
                                    setOnClickListener { updateApplicantApproval(showSellers, userId, "APPROVED", status, ::loadApplications) }
                                }
                                val reject = Button(this@MainActivity).apply {
                                    text = "अस्वीकार करें"
                                    setTextColor(white)
                                    backgroundTintList = android.content.res.ColorStateList.valueOf(Color.DKGRAY)
                                    setOnClickListener { updateApplicantApproval(showSellers, userId, "REJECTED", status, ::loadApplications) }
                                }
                                actions.addView(approve, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
                                actions.addView(reject, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
                                card.addView(actions)
                                val requestInfo = Button(this@MainActivity).apply {
                                    text = "अधिक जानकारी माँगें"
                                    setTextColor(navy)
                                    backgroundTintList = android.content.res.ColorStateList.valueOf(gold)
                                    setOnClickListener {
                                        val messageInput = EditText(this@MainActivity).apply {
                                            hint = "कौन-सी जानकारी चाहिए? (5 से 500 अक्षर)"
                                            minLines = 3
                                            maxLines = 5
                                            setPadding(dp(12), dp(10), dp(12), dp(10))
                                        }
                                        android.app.AlertDialog.Builder(this@MainActivity)
                                            .setTitle("अतिरिक्त जानकारी का अनुरोध")
                                            .setView(messageInput)
                                            .setNegativeButton("रद्द करें", null)
                                            .setPositiveButton("अनुरोध भेजें") { _, _ ->
                                                val message = messageInput.text.toString().trim()
                                                if (message.length !in 5..500) {
                                                    status.text = "अनुरोध 5 से 500 अक्षरों का होना चाहिए।"
                                                } else {
                                                    val route = if (showSellers) {
                                                        "owner/sellers/$userId/request-info"
                                                    } else {
                                                        "owner/delivery-partners/$userId/request-info"
                                                    }
                                                    isEnabled = false
                                                    status.text = "अतिरिक्त जानकारी का अनुरोध भेजा जा रहा है..."
                                                    ApiClient.request(
                                                        route,
                                                        method = "POST",
                                                        accessToken = accessToken,
                                                        body = JSONObject().put("message", message)
                                                    ) { response ->
                                                        isEnabled = true
                                                        response.fold(
                                                            onSuccess = {
                                                                status.text = "जानकारी का अनुरोध दर्ज हुआ। आवेदन अभी भी लंबित और निष्क्रिय है।"
                                                                loadApplications()
                                                            },
                                                            onFailure = { error ->
                                                                status.text = error.message ?: "अनुरोध भेजा नहीं जा सका।"
                                                            }
                                                        )
                                                    }
                                                }
                                            }
                                            .show()
                                    }
                                }
                                card.addView(requestInfo, itemParams())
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
        addHeader(page, "Book a Parcel")
        page.addView(makeText("शुरुआती सेवा क्षेत्र: अमौर, जलालगढ़, कसबा और पूर्णिया शहर। Pickup और Delivery दोनों क्षेत्र चुनें और पूरा गाँव/मोहल्ला व पता लिखें। कीमत Owner की पुष्टि के बाद बताई जाएगी।", 14, muted, false).apply {
            setPadding(0, dp(16), 0, dp(12))
        })

        val serviceAreaKeys = listOf("AMOUR", "JALALGARH", "KASBA", "PURNIA_EAST")
        val serviceAreaLabels = listOf("क्षेत्र चुनें", "Amour", "Jalalgarh", "Kasba", "Purnia city")
        fun areaSpinner(label: String): Spinner {
            page.addView(makeText(label, 14, navy, true).apply { setPadding(0, dp(8), 0, dp(5)) })
            val spinner = Spinner(this)
            spinner.adapter = ArrayAdapter(this, android.R.layout.simple_spinner_dropdown_item, serviceAreaLabels)
            spinner.setSelection(0)
            page.addView(spinner, itemParams())
            return spinner
        }
        val pickupArea = areaSpinner("Pickup प्रखंड")

        val fields = linkedMapOf<String, EditText>()
        fun field(
            key: String,
            hint: String,
            numeric: Boolean = false,
            digitsOnly: Boolean = false,
            maxLength: Int? = null
        ) {
            val input = EditText(this).apply {
                this.hint = hint
                isSingleLine = true
                if (digitsOnly) inputType = InputType.TYPE_CLASS_NUMBER
                else if (numeric) inputType = InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL
                if (maxLength != null) filters = arrayOf(InputFilter.LengthFilter(maxLength))
                setPadding(dp(12), dp(12), dp(12), dp(12))
                background = rounded(white, 10)
            }
            fields[key] = input
            page.addView(input, itemParams())
        }

        field("senderName", "भेजने वाले का नाम")
        field("senderPhone", "भेजने वाले का मोबाइल नंबर (10 अंक)", digitsOnly = true, maxLength = 10)
        field("pickupPincode", "Pickup PIN Code (6 अंक)", digitsOnly = true, maxLength = 6)
        field("pickupAddress", "Pickup गाँव / मोहल्ला और पूरा पता")
        field("receiverName", "पाने वाले का नाम")
        field("receiverPhone", "पाने वाले का मोबाइल नंबर (10 अंक)", digitsOnly = true, maxLength = 10)
        val deliveryArea = areaSpinner("Delivery प्रखंड")
        field("deliveryPincode", "Delivery PIN Code (6 अंक)", digitsOnly = true, maxLength = 6)
        field("deliveryAddress", "Delivery गाँव / मोहल्ला और पूरा पता")
        val categoryKeys = listOf(
            "PACKAGED_FOOD", "GRAINS_PULSES", "SPICES_MASALA", "PERSONAL_CARE",
            "HOME_CLEANING", "STATIONERY", "ELECTRONICS_ACCESSORIES", "HARDWARE_UTENSILS"
        )
        val categoryLabels = listOf(
            "सामान की श्रेणी चुनें", "पैक किया हुआ खाद्य सामान", "अनाज / दाल",
            "मसाले", "पर्सनल केयर", "घर की सफाई का सामान", "स्टेशनरी",
            "इलेक्ट्रॉनिक्स एक्सेसरीज़", "हार्डवेयर / बर्तन"
        )
        val categorySpinner = Spinner(this).apply {
            adapter = ArrayAdapter(this@MainActivity, android.R.layout.simple_spinner_dropdown_item, categoryLabels)
            setSelection(0)
        }
        page.addView(makeText("सामान की श्रेणी", 14, navy, true).apply {
            setPadding(0, dp(8), 0, dp(5))
        })
        page.addView(categorySpinner, itemParams())

        field("itemDescription", "सामान का विवरण")
        field("weightKg", "वजन किलो में (जैसे 2.5)", true)

        val paymentOptions = listOf("भुगतान का तरीका चुनें", "नकद (CASH)", "UPI")
        val paymentSpinner = Spinner(this).apply {
            adapter = ArrayAdapter(this@MainActivity, android.R.layout.simple_spinner_dropdown_item, paymentOptions)
            setSelection(0)
        }
        page.addView(makeText("भुगतान का तरीका", 14, navy, true).apply {
            setPadding(0, dp(8), 0, dp(5))
        })
        page.addView(paymentSpinner, itemParams())

        val status = makeText("", 14, muted, false).apply {
            setPadding(dp(8), dp(12), dp(8), dp(12))
        }
        val submit = Button(this).apply {
            text = "बुकिंग अनुरोध भेजें"
            setTextColor(white)
            backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
        }
        submit.setOnClickListener {
            val values = fields.mapValues { it.value.text.toString().trim() }
            val pickupPosition = pickupArea.selectedItemPosition
            val deliveryPosition = deliveryArea.selectedItemPosition
            val weight = values["weightKg"]?.toDoubleOrNull()
            val categoryPosition = categorySpinner.selectedItemPosition
            val paymentPosition = paymentSpinner.selectedItemPosition
            val category = categoryKeys.getOrNull(categoryPosition - 1).orEmpty()
            val payment = when (paymentPosition) {
                1 -> "CASH"
                2 -> "UPI"
                else -> ""
            }
            val validPhone = Regex("^[6-9]\\d{9}$")
            if (values.values.any { it.isBlank() } ||
                !values["senderPhone"].orEmpty().matches(validPhone) ||
                !values["receiverPhone"].orEmpty().matches(validPhone) ||
                !values["pickupPincode"].orEmpty().matches(Regex("^\\d{6}$")) ||
                !values["deliveryPincode"].orEmpty().matches(Regex("^\\d{6}$")) ||
                pickupPosition !in 1..4 || deliveryPosition !in 1..4 ||
                weight == null || weight <= 0.0 ||
                category.isBlank() || payment.isBlank()) {
                status.text = "सभी जानकारी भरें और Pickup तथा Delivery क्षेत्र चुनें। श्रेणी और भुगतान विकल्प दिए गए नामों में से चुनें।"
                return@setOnClickListener
            }
            val body = JSONObject()
                .put("senderName", values["senderName"])
                .put("senderPhone", values["senderPhone"])
                .put("pickupArea", serviceAreaKeys[pickupPosition - 1])
                .put("pickupPincode", values["pickupPincode"])
                .put("pickupAddress", values["pickupAddress"])
                .put("receiverName", values["receiverName"])
                .put("receiverPhone", values["receiverPhone"])
                .put("deliveryArea", serviceAreaKeys[deliveryPosition - 1])
                .put("deliveryPincode", values["deliveryPincode"])
                .put("deliveryAddress", values["deliveryAddress"])
                .put("itemCategory", category)
                .put("itemDescription", values["itemDescription"])
                .put("weightKg", weight)
                .put("paymentMethod", payment)

            submit.isEnabled = false
            status.text = "बुकिंग अनुरोध भेजा जा रहा है..."
            ApiClient.request("bookings", method = "POST", accessToken = accessToken, body = body) { result ->
                submit.isEnabled = true
                result.fold(
                    onSuccess = { response ->
                        status.text = "बुकिंग अनुरोध प्राप्त हुआ।\nTracking ID: ${response.optString("trackingId")}\nस्थिति: Owner की कीमत की पुष्टि बाकी है।"
                    },
                    onFailure = { error -> status.text = error.message ?: "बुकिंग नहीं हो सकी।" }
                )
            }
        }
        page.addView(submit, itemParams())
        page.addView(status, itemParams())
        val backButton = Button(this).apply {
            text = "मुख्य पेज पर वापस जाएँ"
            setTextColor(white)
            backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
            setOnClickListener { showHome() }
        }
        page.addView(backButton, itemParams())
        if (accessToken.isNullOrBlank()) {
            status.text = "पहले Customer लॉगिन करें।"
            submit.isEnabled = false
        } else if (!ApiClient.isConfigured()) {
            status.text = "Backend HTTPS सर्वर सेट होने के बाद बुकिंग शुरू होगी।"
            submit.isEnabled = false
        }
        setContentView(scroll)
    }
    private fun showCustomerBookingHistoryScreen() {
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

        val status = makeText("आपकी बुकिंग लोड हो रही हैं...", 14, muted, false).apply {
            setPadding(0, dp(14), 0, dp(12))
        }
        page.addView(status)
        val list = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        page.addView(list, itemParams())

        fun load() {
            if (accessToken.isNullOrBlank() || !ApiClient.isConfigured()) {
                status.text = "Customer लॉगिन और Backend HTTPS सर्वर जरूरी है।"
                return
            }
            status.text = "आपकी बुकिंग लोड हो रही हैं..."
            list.removeAllViews()
            ApiClient.request("parcels?limit=100&page=1", accessToken = accessToken) { result ->
                result.fold(
                    onSuccess = { response ->
                        val parcels = response.optJSONArray("parcels")
                        list.removeAllViews()
                        if (parcels == null || parcels.length() == 0) {
                            status.text = "अभी आपकी कोई पार्सल बुकिंग उपलब्ध नहीं है।"
                        } else {
                            status.text = "आपकी कुल दिखाई गई बुकिंग: ${parcels.length()}"
                            for (index in 0 until parcels.length()) {
                                val parcel = parcels.optJSONObject(index) ?: continue
                                val card = LinearLayout(this@MainActivity).apply {
                                    orientation = LinearLayout.VERTICAL
                                    setPadding(dp(14), dp(12), dp(14), dp(12))
                                    background = rounded(white, 12)
                                    elevation = dp(1).toFloat()
                                }
                                val trackingId = parcel.optString("tracking_id", "—")
                                card.addView(makeText(trackingId, 16, navy, true))
                                card.addView(makeText(
                                    "स्थिति: ${parcel.optString("status", "—")}\n" +
                                        "भुगतान: ${parcel.optString("payment_status", "—")}\n" +
                                        "पार्सल श्रेणी: ${parcel.optString("item_category", "—")}\n" +
                                        "वजन: ${parcel.optString("weight_kg", "—")} kg\n" +
                                        "बुकिंग तारीख: ${parcel.optString("created_at", "—")}\n" +
                                        "गतिविधियाँ देखने के लिए इस कार्ड पर टैप करें।",
                                    13, muted, false
                                ).apply { setPadding(0, dp(7), 0, 0) })
                                card.setOnClickListener { showCustomerParcelTracking(trackingId) }
                                list.addView(card, itemParams())
                            }
                        }
                    },
                    onFailure = { error ->
                        status.text = error.message ?: "बुकिंग की सूची लोड नहीं हुई।"
                    }
                )
            }
        }

        val refresh = Button(this).apply {
            text = "बुकिंग Refresh करें"
            setOnClickListener { load() }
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
        load()
    }

    private fun showCustomerParcelTracking(trackingId: String) {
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
        val status = makeText("पार्सल की जानकारी लोड हो रही है...", 14, muted, false).apply {
            setPadding(0, dp(14), 0, dp(12))
        }
        val details = makeText("", 14, navy, false).apply {
            setPadding(dp(14), dp(14), dp(14), dp(14))
            background = rounded(white, 12)
        }
        page.addView(status)
        page.addView(details, itemParams())
        val back = Button(this).apply {
            text = "बुकिंग हिस्ट्री पर वापस जाएँ"
            setTextColor(white)
            backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
            setOnClickListener { showCustomerBookingHistoryScreen() }
        }
        page.addView(back, itemParams())
        setContentView(scroll)

        if (accessToken.isNullOrBlank() || !ApiClient.isConfigured()) {
            status.text = "Customer लॉगिन और Backend HTTPS सर्वर जरूरी है।"
            return
        }
        ApiClient.request("parcels/$trackingId", accessToken = accessToken) { result ->
            result.fold(
                onSuccess = { response ->
                    val parcel = response.optJSONObject("parcel")
                    if (parcel == null) {
                        status.text = "पार्सल की जानकारी उपलब्ध नहीं है।"
                    } else {
                        status.text = "Tracking ID: $trackingId"
                        val lines = mutableListOf(
                            "वर्तमान स्थिति: ${parcel.optString("status", "—")}",
                            "भुगतान स्थिति: ${parcel.optString("payment_status", "—")}",
                            "पार्सल श्रेणी: ${parcel.optString("item_category", "—")}",
                            "वजन: ${parcel.optString("weight_kg", "—")} kg",
                            "बुकिंग तारीख: ${parcel.optString("created_at", "—")}",
                            "",
                            "पार्सल गतिविधियाँ:"
                        )
                        val events = response.optJSONArray("events")
                        if (events != null && events.length() > 0) {
                            for (index in 0 until events.length()) {
                                val event = events.optJSONObject(index) ?: continue
                                lines.add("• ${event.optString("event_type", "—")} — ${event.optString("description", "—")}")
                                val time = event.optString("created_at")
                                if (time.isNotBlank()) lines.add("  $time")
                            }
                        } else {
                            lines.add("अभी कोई अतिरिक्त गतिविधि दर्ज नहीं है।")
                        }
                        details.text = lines.joinToString("\n")
                    }
                },
                onFailure = { error ->
                    status.text = error.message ?: "Tracking जानकारी लोड नहीं हुई।"
                }
            )
        }
    }


    private fun showSellerPickupAddressScreen() {
        val scroll = ScrollView(this).apply {
            setBackgroundColor(backgroundColor)
            isFillViewport = true
        }
        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(22), dp(20), dp(30))
        }
        scroll.addView(page)
        addHeader(page, "Seller Pickup Address")
        page.addView(makeText(
            "यह वही दुकान या घर का पता है जहाँ से NAJAKAT EXPRESS पार्सल उठाएगा। सही और पूरा पता लिखें। पता बदलने पर सुरक्षा के लिए Seller लॉगिन रोक दिया जाएगा और Owner नए पते की जाँच करके दोबारा मंजूरी देगा।",
            14, muted, false
        ).apply { setPadding(0, dp(14), 0, dp(12)) })

        val address = EditText(this).apply {
            hint = "घर/दुकान नंबर, गली, गाँव/मोहल्ला, प्रखंड, जिला, PIN"
            minLines = 3
            maxLines = 5
            gravity = Gravity.TOP or Gravity.START
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES or InputType.TYPE_TEXT_FLAG_MULTI_LINE
            setPadding(dp(12), dp(12), dp(12), dp(12))
            background = rounded(white, 10)
        }
        page.addView(address, itemParams())
        val profileInfo = makeText("आपका मौजूदा Pickup पता लोड हो रहा है...", 13, muted, false)
        page.addView(profileInfo.apply { setPadding(0, dp(8), 0, dp(10)) })
        val status = makeText("", 14, navy, true).apply { setPadding(0, dp(8), 0, dp(10)) }
        page.addView(status)

        val save = Button(this).apply {
            text = "नया Pickup पता सेव करें"
            setTextColor(white)
            backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
        }
        page.addView(save, itemParams())
        val back = Button(this).apply {
            text = "मुख्य पेज पर वापस जाएँ"
            setOnClickListener { showHome() }
        }
        page.addView(back, itemParams())

        if (accessToken.isNullOrBlank() || !ApiClient.isConfigured()) {
            profileInfo.text = "Seller लॉगिन और Backend HTTPS सर्वर जरूरी है।"
            save.isEnabled = false
        } else {
            ApiClient.request("auth/seller/profile", accessToken = accessToken) { result ->
                result.fold(
                    onSuccess = { response ->
                        val profile = response.optJSONObject("profile")
                        if (profile != null) {
                            address.setText(profile.optString("pickupAddress"))
                            profileInfo.text = "व्यवसाय: ${profile.optString("businessName")} • सेवा क्षेत्र: ${profile.optString("serviceArea")} • मंजूरी: ${profile.optString("approvalStatus")}"
                        } else {
                            profileInfo.text = "Seller profile उपलब्ध नहीं है।"
                            save.isEnabled = false
                        }
                    },
                    onFailure = { error ->
                        profileInfo.text = error.message ?: "Pickup पता लोड नहीं हुआ।"
                        save.isEnabled = false
                    }
                )
            }
        }

        save.setOnClickListener {
            val newAddress = address.text.toString().trim()
            if (newAddress.length < 8) {
                status.text = "कृपया कम से कम 8 अक्षर का पूरा Pickup पता लिखें।"
                return@setOnClickListener
            }
            save.isEnabled = false
            status.text = "पता सुरक्षित रूप से सेव हो रहा है..."
            val body = JSONObject().put("pickupAddress", newAddress)
            ApiClient.request(
                "auth/seller/pickup-address",
                method = "PATCH",
                accessToken = accessToken,
                body = body
            ) { result ->
                result.fold(
                    onSuccess = { response ->
                        val changed = response.optBoolean("changed", false)
                        if (changed) {
                            status.text = "पता सेव हो गया। Owner की जाँच और मंजूरी तक आपका लॉगिन बंद रहेगा।"
                            accessToken = null
                            TokenStore.clear(this@MainActivity)
                            address.isEnabled = false
                            save.isEnabled = false
                            back.text = "लॉगिन स्क्रीन पर जाएँ"
                            back.setOnClickListener { showLoginScreen() }
                        } else {
                            status.text = response.optString("message", "कोई बदलाव नहीं हुआ।")
                            save.isEnabled = true
                        }
                    },
                    onFailure = { error ->
                        status.text = error.message ?: "Pickup पता सेव नहीं हुआ।"
                        save.isEnabled = true
                    }
                )
            }
        }
        setContentView(scroll)
    }

    private fun showSellerParcelHistoryScreen() {
        val scroll = ScrollView(this).apply {
            setBackgroundColor(backgroundColor)
            isFillViewport = true
        }
        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(22), dp(20), dp(30))
        }
        scroll.addView(page)
        addHeader(page, "My Parcel History")

        val status = makeText("आपकी बुकिंग लोड हो रही हैं...", 14, muted, false).apply {
            setPadding(0, dp(14), 0, dp(12))
        }
        page.addView(status)

        val list = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        page.addView(list, itemParams())

        fun money(paise: Long): String = String.format("₹%.2f", paise / 100.0)

        fun load() {
            if (accessToken.isNullOrBlank() || !ApiClient.isConfigured()) {
                status.text = "Seller लॉगिन और Backend HTTPS सर्वर जरूरी है।"
                return
            }
            status.text = "आपकी बुकिंग लोड हो रही हैं..."
            list.removeAllViews()
            ApiClient.request("parcels?limit=100&page=1", accessToken = accessToken) { result ->
                result.fold(
                    onSuccess = { response ->
                        val parcels = response.optJSONArray("parcels")
                        list.removeAllViews()
                        if (parcels == null || parcels.length() == 0) {
                            status.text = "अभी आपकी कोई पार्सल बुकिंग उपलब्ध नहीं है।"
                        } else {
                            status.text = "आपकी कुल दिखाई गई बुकिंग: ${parcels.length()}"
                            for (index in 0 until parcels.length()) {
                                val parcel = parcels.optJSONObject(index) ?: continue
                                val tracking = parcel.optString("tracking_id", "—")
                                val amount = if (parcel.isNull("final_amount_paise")) {
                                    "कीमत अभी Owner की पुष्टि की प्रतीक्षा में है"
                                } else {
                                    "ग्राहक की पार्सल कीमत: ${money(parcel.optLong("final_amount_paise"))}"
                                }
                                val ledgerTotal = parcel.optLong("seller_earning_total_paise")
                                val ledgerPaid = parcel.optLong("seller_earning_paid_paise")
                                val ledgerPending = (ledgerTotal - ledgerPaid).coerceAtLeast(0)
                                val earningText = if (ledgerTotal <= 0) {
                                    "Seller payout: अभी कोई वास्तविक earning entry दर्ज नहीं"
                                } else {
                                    "Seller की दर्ज कमाई: ${money(ledgerTotal)}\nभुगतान हो चुका: ${money(ledgerPaid)}\nबाकी payout: ${money(ledgerPending)}"
                                }
                                val card = LinearLayout(this@MainActivity).apply {
                                    orientation = LinearLayout.VERTICAL
                                    setPadding(dp(14), dp(12), dp(14), dp(12))
                                    background = rounded(white, 12)
                                    elevation = dp(1).toFloat()
                                }
                                card.addView(makeText(tracking, 16, navy, true))
                                card.addView(makeText(
                                    "स्थिति: ${parcel.optString("status")}\nग्राहक भुगतान स्थिति: ${parcel.optString("payment_status")}\n$amount\n$earningText",
                                    13, muted, false
                                ).apply { setPadding(0, dp(7), 0, 0) })
                                list.addView(card, itemParams())
                            }
                        }
                    },
                    onFailure = { error ->
                        status.text = error.message ?: "बुकिंग की सूची लोड नहीं हुई।"
                    }
                )
            }
        }

        val refresh = Button(this).apply {
            text = "बुकिंग Refresh करें"
            setOnClickListener { load() }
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
        load()
    }

    private fun showDeliveryTasks() {
        val scroll = ScrollView(this).apply {
            setBackgroundColor(backgroundColor)
            isFillViewport = true
        }
        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(22), dp(20), dp(30))
        }
        scroll.addView(page)
        addHeader(page, "My Delivery Tasks")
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
        setContentView(scroll)

        fun loadTasks() {
            statusView.text = "आपके पार्सल लोड हो रहे हैं..."
            ApiClient.request("parcels/delivery-tasks?limit=100&page=1", accessToken = accessToken) { result ->
                page.removeViews(3, (page.childCount - 3).coerceAtLeast(0))
                result.fold(
                    onSuccess = { response ->
                        val parcels = response.optJSONArray("parcels")
                        if (parcels == null || parcels.length() == 0) {
                            statusView.text = "अभी आपको कोई पार्सल नहीं सौंपा गया है।"
                        } else {
                            statusView.text = "कुल पार्सल: ${parcels.length()}"
                            for (i in 0 until parcels.length()) {
                                val parcel = parcels.optJSONObject(i) ?: continue
                                val tracking = parcel.optString("tracking_id")
                                val state = parcel.optString("status")
                                val weight = parcel.optDouble("weight_kg", 0.0)
                                val card = LinearLayout(this@MainActivity).apply {
                                    orientation = LinearLayout.VERTICAL
                                    setPadding(dp(14), dp(14), dp(14), dp(14))
                                    background = rounded(white, 12)
                                    elevation = dp(1).toFloat()
                                }
                                card.addView(makeText(tracking, 16, navy, true))
                                card.addView(makeText(
                                    "स्थिति: $state\nभेजने वाले: ${parcel.optString("sender_name")}\nमोबाइल: ${parcel.optString("sender_phone")}\nPickup पता: ${parcel.optString("pickup_address")}\nपाने वाले: ${parcel.optString("receiver_name")}\nमोबाइल: ${parcel.optString("receiver_phone")}\nDelivery पता: ${parcel.optString("delivery_address")}\nसामान: ${parcel.optString("item_category")} - ${parcel.optString("item_description")}\nवजन: $weight kg",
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
                                page.addView(card, itemParams())
                            }
                        }
                    },
                    onFailure = { error -> statusView.text = error.message ?: "पार्सल लोड नहीं हो सके।" }
                )
            }
        }
        if (accessToken.isNullOrBlank()) statusView.text = "Delivery Partner लॉगिन जरूरी है।"
        else if (!ApiClient.isConfigured()) statusView.text = "Backend HTTPS सर्वर सेट होने के बाद Delivery Tasks चलेंगे।"
        else loadTasks()
    }



    private fun showDeliveryFinanceScreen(showHistory: Boolean) {
        val scroll = ScrollView(this).apply {
            setBackgroundColor(backgroundColor)
            isFillViewport = true
        }
        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(22), dp(20), dp(30))
        }
        scroll.addView(page)
        addHeader(page, if (showHistory) "Delivery History" else "My Earnings")
        val status = makeText("आपका रिकॉर्ड लोड हो रहा है...", 14, muted, false).apply {
            setPadding(0, dp(14), 0, dp(12))
        }
        page.addView(status)
        val summary = makeText("", 15, navy, true).apply {
            setPadding(dp(14), dp(14), dp(14), dp(14))
            background = rounded(white, 12)
        }
        page.addView(summary, itemParams())
        val list = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        page.addView(list, itemParams())

        fun money(paise: Long): String = String.format("₹%.2f", paise / 100.0)

        fun load() {
            if (accessToken.isNullOrBlank() || !ApiClient.isConfigured()) {
                status.text = "Delivery Partner लॉगिन और Backend HTTPS सर्वर जरूरी है।"
                summary.text = ""
                return
            }
            status.text = "आपका रिकॉर्ड लोड हो रहा है..."
            summary.text = ""
            list.removeAllViews()
            ApiClient.request("parcels?limit=100&page=1", accessToken = accessToken) { result ->
                result.fold(
                    onSuccess = { response ->
                        val parcels = response.optJSONArray("parcels")
                        var total = 0L
                        var paid = 0L
                        var deliveredCount = 0
                        val visible = mutableListOf<JSONObject>()
                        if (parcels != null) {
                            for (index in 0 until parcels.length()) {
                                val parcel = parcels.optJSONObject(index) ?: continue
                                val earned = parcel.optLong("delivery_earning_total_paise")
                                val settled = parcel.optLong("delivery_earning_paid_paise")
                                total += earned
                                paid += settled
                                if (parcel.optString("status") == "DELIVERED") {
                                    deliveredCount++
                                }
                                if (!showHistory || parcel.optString("status") == "DELIVERED") {
                                    visible.add(parcel)
                                }
                            }
                        }
                        val pending = (total - paid).coerceAtLeast(0)
                        status.text = if (showHistory) {
                            "आपकी पूरी हुई डिलीवरी: $deliveredCount"
                        } else {
                            "दिखाए गए अधिकतम 100 सौंपे गए पार्सल का हिसाब"
                        }
                        summary.text = if (showHistory) {
                            "पूरी डिलीवरी: $deliveredCount"
                        } else {
                            "कुल दर्ज कमाई: ${money(total)}\nभुगतान हो चुका: ${money(paid)}\nबाकी दर्ज payout: ${money(pending)}"
                        }
                        if (visible.isEmpty()) {
                            list.addView(makeText(
                                if (showHistory) "अभी कोई पूरी हुई डिलीवरी उपलब्ध नहीं है।" else "अभी कोई कमाई या सौंपा गया पार्सल उपलब्ध नहीं है।",
                                14, muted, false
                            ).apply { setPadding(0, dp(12), 0, dp(12)) })
                        } else {
                            for (parcel in visible) {
                                val card = LinearLayout(this@MainActivity).apply {
                                    orientation = LinearLayout.VERTICAL
                                    setPadding(dp(14), dp(12), dp(14), dp(12))
                                    background = rounded(white, 12)
                                    elevation = dp(1).toFloat()
                                }
                                val tracking = parcel.optString("tracking_id", "—")
                                val earned = parcel.optLong("delivery_earning_total_paise")
                                val settled = parcel.optLong("delivery_earning_paid_paise")
                                card.addView(makeText(tracking, 16, navy, true))
                                val details = if (showHistory) {
                                    "स्थिति: DELIVERED\nतारीख: ${parcel.optString("created_at", "—")}"
                                } else {
                                    "स्थिति: ${parcel.optString("status", "—")}\nदर्ज कमाई: ${money(earned)}\nभुगतान हो चुका: ${money(settled)}\nबाकी payout: ${money((earned - settled).coerceAtLeast(0))}"
                                }
                                card.addView(makeText(details, 13, muted, false).apply {
                                    setPadding(0, dp(7), 0, 0)
                                })
                                list.addView(card, itemParams())
                            }
                        }
                    },
                    onFailure = { error ->
                        status.text = error.message ?: "रिकॉर्ड लोड नहीं हुआ।"
                    }
                )
            }
        }

        val refresh = Button(this).apply {
            text = "रिकॉर्ड Refresh करें"
            setOnClickListener { load() }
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
        load()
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

    private fun showOwnerParcelsScreen() {
        val scroll = ScrollView(this).apply { setBackgroundColor(backgroundColor); isFillViewport = true }
        val page = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(20), dp(22), dp(20), dp(30)) }
        scroll.addView(page)
        addHeader(page, "Parcel Management")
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
            page.removeViews(4, (page.childCount - 4).coerceAtLeast(0))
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
                card.addView(makeText(
                    "स्थिति: ${p.optString("status")}\nभुगतान: ${p.optString("payment_status")}\nश्रेणी: ${p.optString("item_category")}\nवजन: ${p.optDouble("weight_kg")} kg",
                    14, muted, false
                ).apply { setPadding(0, dp(7), 0, dp(8)) })
                card.addView(makeText(
                    "भेजने वाला: ${p.optString("sender_name")} (${p.optString("sender_phone")})\nPickup: ${p.optString("pickup_area")} - PIN ${p.optString("pickup_pincode")}\nPickup पता: ${p.optString("pickup_address")}\nपाने वाला: ${p.optString("receiver_name")} (${p.optString("receiver_phone")})\nDelivery: ${p.optString("delivery_area")} - PIN ${p.optString("delivery_pincode")}\nDelivery पता: ${p.optString("delivery_address")}",
                    13, muted, false
                ).apply { setPadding(0, dp(2), 0, dp(8)) })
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
        addHeader(page, "Payments & Reports")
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
            addMetric("ग्राहकों से सत्यापित कुल भुगतान", money(payments.optLong("receivedPaise")))
            addMetric("बाकी / लंबित भुगतान", money(payments.optLong("pendingPaise")))
            addMetric("Seller/Delivery को लंबित भुगतान", money(payouts.optLong("pendingPaise")))
            addMetric("मंजूर, भुगतान बाकी", money(payouts.optLong("approvedPaise")))
            addMetric("भुगतान पूरा (Ledger)", money(payouts.optLong("paidPaise")))
            addMetric("मंजूरी के लिए Seller", approvals.optInt("sellers").toString())
            addMetric("मंजूरी के लिए Delivery Partner", approvals.optInt("deliveryPartners").toString())
            addMetric("सक्रिय ग्राहक / Seller / Delivery",
                "${people.optInt("customers")} / ${people.optInt("sellers")} / ${people.optInt("deliveryPartners")}")
            val payoutBreakdown = payouts.optJSONArray("byEntryType")
            page.addView(makeText("कमाई और कमीशन का विवरण", 17, navy, true).apply {
                setPadding(0, dp(16), 0, dp(8))
            })
            if (payoutBreakdown == null || payoutBreakdown.length() == 0) {
                page.addView(makeText("अभी Seller, Delivery या Company Commission की ledger entries उपलब्ध नहीं हैं।", 14, muted, false))
            } else {
                for (i in 0 until payoutBreakdown.length()) {
                    val entry = payoutBreakdown.optJSONObject(i) ?: continue
                    val entryType = when (entry.optString("entryType")) {
                        "SELLER_EARNING" -> "Seller की कमाई"
                        "DELIVERY_EARNING" -> "Delivery Partner की कमाई"
                        "COMPANY_COMMISSION" -> "NAJAKAT EXPRESS कमीशन"
                        "ADJUSTMENT" -> "अन्य समायोजन"
                        else -> entry.optString("entryType", "अन्य")
                    }
                    val entryStatus = when (entry.optString("status")) {
                        "PENDING" -> "लंबित"
                        "APPROVED" -> "मंजूर, भुगतान बाकी"
                        "PAID" -> "भुगतान दर्ज"
                        "REVERSED" -> "Reverse"
                        else -> entry.optString("status", "—")
                    }
                    page.addView(makeText(
                        "$entryType • $entryStatus\nरकम: ${money(entry.optLong("amountPaise"))} • रिकॉर्ड: ${entry.optInt("entryCount")}",
                        14, muted, false
                    ).apply {
                        setPadding(dp(12), dp(10), dp(12), dp(10))
                        background = rounded(white, 8)
                    }, itemParams())
                }
            }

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

    private fun showOwnerPayoutScreen() {
        val scroll = ScrollView(this).apply {
            setBackgroundColor(backgroundColor)
            isFillViewport = true
        }
        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(22), dp(20), dp(30))
        }
        scroll.addView(page)
        addHeader(page, "Seller & Delivery Payouts")
        val status = makeText("भुगतान रिकॉर्ड लोड हो रहे हैं...", 14, muted, false).apply {
            setPadding(0, dp(12), 0, dp(10))
        }
        page.addView(status)
        val list = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        page.addView(list, itemParams())

        fun money(paise: Long): String = String.format("₹%.2f", paise / 100.0)
        fun confirmAction(title: String, message: String, action: () -> Unit) {
            AlertDialog.Builder(this@MainActivity)
                .setTitle(title)
                .setMessage(message)
                .setNegativeButton("रद्द करें", null)
                .setPositiveButton("पुष्टि करें") { _, _ -> action() }
                .show()
        }

        fun loadPayouts() {
            if (accessToken.isNullOrBlank() || !ApiClient.isConfigured()) {
                status.text = "Owner लॉगिन और Backend HTTPS सर्वर जरूरी है।"
                return
            }
            status.text = "भुगतान रिकॉर्ड लोड हो रहे हैं..."
            list.removeAllViews()
            ApiClient.request("owner-operations/payout-ledger?limit=100&offset=0", accessToken = accessToken) { result ->
                result.fold(
                    onSuccess = { response ->
                        val payouts = response.optJSONArray("payouts")
                        list.removeAllViews()
                        if (payouts == null || payouts.length() == 0) {
                            status.text = "अभी कोई payout ledger entry उपलब्ध नहीं है।"
                        } else {
                            status.text = "कुल रिकॉर्ड: ${payouts.length()} (नवीनतम 100)"
                            for (index in 0 until payouts.length()) {
                                val payout = payouts.optJSONObject(index) ?: continue
                                val payoutId = payout.optLong("id")
                                val recipient = payout.optString("recipient_name", "—")
                                val phone = payout.optString("recipient_phone", "—")
                                val tracking = payout.optString("tracking_id", "पार्सल लिंक उपलब्ध नहीं")
                                val type = payout.optString("entry_type", "—")
                                val amount = money(payout.optLong("amount_paise"))
                                val payoutStatus = payout.optString("status", "—")
                                val reference = EditText(this@MainActivity).apply {
                                    hint = "बैंक/UPI Reference Number (Paid के लिए जरूरी)"
                                    isSingleLine = true
                                    setPadding(dp(10), dp(10), dp(10), dp(10))
                                    background = rounded(white, 8)
                                }
                                val card = LinearLayout(this@MainActivity).apply {
                                    orientation = LinearLayout.VERTICAL
                                    setPadding(dp(14), dp(12), dp(14), dp(12))
                                    background = rounded(white, 12)
                                    elevation = dp(1).toFloat()
                                }
                                card.addView(makeText("Payout #$payoutId • $recipient", 15, navy, true))
                                card.addView(makeText(
                                    "मोबाइल: $phone\nTracking: $tracking\nप्रकार: $type\nरकम: $amount\nस्थिति: $payoutStatus\nReference: ${payout.optString("reference_note", "—")}",
                                    13, muted, false
                                ).apply { setPadding(0, dp(6), 0, dp(8)) })
                                card.addView(reference, itemParams())
                                fun updatePayout(nextStatus: String, note: String? = null) {
                                    val body = JSONObject().put("status", nextStatus)
                                    if (!note.isNullOrBlank()) body.put("referenceNote", note.trim())
                                    ApiClient.request(
                                        "owner-operations/payout-ledger/$payoutId/status",
                                        method = "POST",
                                        accessToken = accessToken,
                                        body = body
                                    ) { updateResult ->
                                        updateResult.fold(
                                            onSuccess = {
                                                status.text = "Payout #$payoutId अपडेट हुआ: $nextStatus"
                                                loadPayouts()
                                            },
                                            onFailure = { error ->
                                                status.text = error.message ?: "Payout अपडेट नहीं हुआ।"
                                            }
                                        )
                                    }
                                }
                                when (payoutStatus) {
                                    "PENDING" -> {
                                        val approve = Button(this@MainActivity).apply {
                                            text = "Approve करें"
                                            setOnClickListener {
                                                confirmAction("Payout मंजूर करें?", "इस payout entry को मंजूर करने की पुष्टि करें। अभी बैंक/UPI से पैसा नहीं भेजा जाएगा।") {
                                                    updatePayout("APPROVED")
                                                }
                                            }
                                        }
                                        card.addView(approve, itemParams())
                                        val reverse = Button(this@MainActivity).apply {
                                            text = "गलत Entry Reverse करें"
                                            setOnClickListener {
                                                confirmAction("Payout Reverse करें?", "यह payout entry गलत है और इसे Reverse करना है?") {
                                                    updatePayout("REVERSED", "Owner reversal: payout entry reviewed")
                                                }
                                            }
                                        }
                                        card.addView(reverse, itemParams())
                                    }
                                    "APPROVED" -> {
                                        val paid = Button(this@MainActivity).apply {
                                            text = "भुगतान हो चुका है — Reference दर्ज करें"
                                            setOnClickListener {
                                                val note = reference.text.toString().trim()
                                                if (note.length < 3) {
                                                    status.text = "Paid दर्ज करने से पहले असली बैंक/UPI Reference Number भरें।"
                                                } else confirmAction("भुगतान की पुष्टि करें?", "क्या आपने बैंक/UPI से ${amount} वास्तव में भेज दिया है? Reference: $note") {
                                                    updatePayout("PAID", note)
                                                }
                                            }
                                        }
                                        card.addView(paid, itemParams())
                                        val reverse = Button(this@MainActivity).apply {
                                            text = "गलत Entry Reverse करें"
                                            setOnClickListener {
                                                confirmAction("Payout Reverse करें?", "यह payout entry गलत है और इसे Reverse करना है?") {
                                                    updatePayout("REVERSED", "Owner reversal: payout entry reviewed")
                                                }
                                            }
                                        }
                                        card.addView(reverse, itemParams())
                                    }
                                }
                                list.addView(card, itemParams())
                            }
                        }
                    },
                    onFailure = { error ->
                        status.text = error.message ?: "Payout रिकॉर्ड लोड नहीं हुए।"
                    }
                )
            }
        }

        val refresh = Button(this).apply {
            text = "Payout Refresh करें"
            setOnClickListener { loadPayouts() }
        }
        page.addView(refresh, 0)
        val note = makeText(
            "महत्वपूर्ण: यह स्क्रीन बैंक या UPI से पैसा नहीं भेजती। पहले वास्तविक भुगतान अपने बैंक/UPI से करें, फिर सही Reference Number डालकर Paid दर्ज करें।",
            13, muted, false
        ).apply { setPadding(0, dp(8), 0, dp(12)) }
        page.addView(note, 1)
        val back = Button(this).apply {
            text = "मुख्य पेज पर वापस जाएँ"
            setTextColor(white)
            backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
            setOnClickListener { showHome() }
        }
        page.addView(back, itemParams())
        setContentView(scroll)
        loadPayouts()
    }

    private fun showOwnerAssignmentScreen() {
        val scroll = ScrollView(this).apply {
            setBackgroundColor(backgroundColor)
            isFillViewport = true
        }
        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(22), dp(20), dp(30))
        }
        scroll.addView(page)
        addHeader(page, "Assign Delivery Parcels")
        page.addView(makeText(
            "पहले पार्सल की NRK Tracking ID भरें। फिर सूची से सक्रिय और Owner-approved Delivery Partner चुनें। पार्सल की कीमत Confirm और भुगतान PAID होना जरूरी है।",
            14, muted, false
        ).apply { setPadding(0, dp(14), 0, dp(12)) })

        val tracking = EditText(this).apply {
            hint = "NRK-2026-000001"
            isSingleLine = true
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS
            setPadding(dp(12), dp(12), dp(12), dp(12))
            background = rounded(white, 10)
        }
        page.addView(tracking, itemParams())
        val status = makeText("Delivery Partner सूची लोड करने के लिए नीचे बटन दबाएँ।", 14, muted, false).apply {
            setPadding(dp(10), dp(12), dp(10), dp(12))
            background = rounded(white, 10)
        }
        page.addView(status, itemParams())
        val partnerList = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        page.addView(partnerList, itemParams())

        fun loadPartners() {
            if (accessToken.isNullOrBlank() || !ApiClient.isConfigured()) {
                status.text = "Owner लॉगिन और Backend HTTPS सर्वर जरूरी है।"
                return
            }
            status.text = "मंजूर Delivery Partner लोड हो रहे हैं..."
            partnerList.removeAllViews()
            ApiClient.request("owner-operations/delivery-partners", accessToken = accessToken) { result ->
                result.fold(
                    onSuccess = { response ->
                        val partners = response.optJSONArray("deliveryPartners")
                        partnerList.removeAllViews()
                        if (partners == null || partners.length() == 0) {
                            status.text = "अभी कोई सक्रिय और मंजूर Delivery Partner उपलब्ध नहीं है।"
                        } else {
                            status.text = "उपलब्ध Delivery Partner: ${partners.length()}"
                            for (index in 0 until partners.length()) {
                                val partner = partners.optJSONObject(index) ?: continue
                                val partnerId = partner.optInt("id")
                                val name = partner.optString("full_name")
                                val phone = partner.optString("phone")
                                val area = partner.optString("service_area")
                                val active = partner.optInt("active_parcels")
                                val card = LinearLayout(this@MainActivity).apply {
                                    orientation = LinearLayout.VERTICAL
                                    setPadding(dp(14), dp(12), dp(14), dp(12))
                                    background = rounded(white, 12)
                                    elevation = dp(1).toFloat()
                                }
                                card.addView(makeText(name, 16, navy, true))
                                card.addView(makeText(
                                    "मोबाइल: $phone\nसेवा क्षेत्र: $area\nसक्रिय पार्सल: $active",
                                    13, muted, false
                                ).apply { setPadding(0, dp(6), 0, dp(8)) })
                                val assign = Button(this@MainActivity).apply {
                                    text = "इस Partner को पार्सल सौंपें"
                                    setTextColor(white)
                                    backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
                                    setOnClickListener {
                                        val trackingId = tracking.text.toString().trim().uppercase()
                                        if (!trackingId.matches(Regex("^NRK-\\d{4}-\\d{6}$"))) {
                                            status.text = "पहले सही NRK Tracking ID दर्ज करें।"
                                            return@setOnClickListener
                                        }
                                        if (partnerId <= 0) {
                                            status.text = "Partner की पहचान सही नहीं है।"
                                            return@setOnClickListener
                                        }
                                        isEnabled = false
                                        status.text = "पार्सल असाइन किया जा रहा है..."
                                        val body = JSONObject().put("deliveryPartnerId", partnerId)
                                        ApiClient.request(
                                            "owner/parcels/$trackingId/assign-delivery",
                                            method = "PATCH",
                                            accessToken = accessToken,
                                            body = body
                                        ) { assigned ->
                                            isEnabled = true
                                            assigned.fold(
                                                onSuccess = {
                                                    status.text = "पार्सल $trackingId सफलतापूर्वक $name को सौंपा गया।"
                                                    loadPartners()
                                                },
                                                onFailure = { error ->
                                                    status.text = error.message ?: "पार्सल असाइन नहीं हुआ।"
                                                }
                                            )
                                        }
                                    }
                                }
                                card.addView(assign)
                                partnerList.addView(card, itemParams())
                            }
                        }
                    },
                    onFailure = { error -> status.text = error.message ?: "Partner सूची लोड नहीं हुई।" }
                )
            }
        }

        val refresh = Button(this).apply {
            text = "Partner सूची Refresh करें"
            setOnClickListener { loadPartners() }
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
        loadPartners()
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
                AlertDialog.Builder(this@MainActivity)
                    .setTitle("Delivery OTP जारी करें?")
                    .setMessage("क्या आपने Tracking ID और सही ग्राहक की पहचान जाँच ली है? OTP केवल ग्राहक को सुरक्षित तरीके से दें। यह 10 मिनट में समाप्त होगा।")
                    .setNegativeButton("रद्द करें", null)
                    .setPositiveButton("पुष्टि करें") { _, _ ->
                        this.isEnabled = false
                        result.text = "OTP जारी किया जा रहा है..."
                        ApiClient.request("parcels/$id/delivery-otp", method = "POST", accessToken = accessToken) { response ->
                            this.isEnabled = true
                            result.text = response.fold(
                                onSuccess = { json ->
                                    "Tracking ID: $id\nOTP: ${json.optString("otp")}\nसमय सीमा: 10 मिनट\nइस OTP को केवल सही ग्राहक को सुरक्षित रूप से दें।"
                                },
                                onFailure = { error -> error.message ?: "OTP जारी नहीं हुआ।" }
                            )
                        }
                    }
                    .show()
            }
        }
        page.addView(issue, itemParams())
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

    private fun showSupportScreen(ownerMode: Boolean) {
        val scroll = ScrollView(this).apply {
            setBackgroundColor(backgroundColor)
            isFillViewport = true
        }
        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(22), dp(20), dp(30))
        }
        scroll.addView(page)
        addHeader(page, if (ownerMode) "Customer Support" else "Help & Support")

        val status = makeText(
            if (ownerMode) "शिकायतें लोड की जा रही हैं..." else "अपनी शिकायत दर्ज करें या पुरानी शिकायत की स्थिति देखें।",
            14, muted, false
        ).apply { setPadding(dp(10), dp(12), dp(10), dp(12)); background = rounded(white, 10) }
        page.addView(status, itemParams())

        val list = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        page.addView(list, itemParams())

        fun loadComplaints() {
            if (accessToken.isNullOrBlank() || !ApiClient.isConfigured()) {
                status.text = "लॉगिन और Backend HTTPS सर्वर जरूरी है।"
                return
            }
            status.text = "शिकायतों का रिकॉर्ड लोड हो रहा है..."
            list.removeAllViews()
            val endpoint = if (ownerMode) "support/owner/complaints" else "support/complaints"
            ApiClient.request(endpoint, accessToken = accessToken) { result ->
                result.fold(
                    onSuccess = { response ->
                        val tickets = response.optJSONArray("complaints")
                        list.removeAllViews()
                        if (tickets == null || tickets.length() == 0) {
                            status.text = if (ownerMode) "अभी कोई शिकायत दर्ज नहीं है।" else "अभी आपकी कोई शिकायत दर्ज नहीं है।"
                        } else {
                            status.text = "कुल शिकायतें: " + tickets.length()
                            for (index in 0 until tickets.length()) {
                                val ticket = tickets.optJSONObject(index) ?: continue
                                val id = ticket.optInt("id")
                                val category = ticket.optString("category")
                                val ticketStatus = ticket.optString("status")
                                val tracking = ticket.optString("tracking_id", "")
                                val card = LinearLayout(this@MainActivity).apply {
                                    orientation = LinearLayout.VERTICAL
                                    setPadding(dp(14), dp(12), dp(14), dp(12))
                                    background = rounded(white, 12)
                                    elevation = dp(1).toFloat()
                                }
                                val heading = if (ownerMode) {
                                    "Ticket #" + id + " — " + ticket.optString("full_name") + " (" + ticket.optString("role") + ")"
                                } else {
                                    "Ticket #" + id
                                }
                                card.addView(makeText(heading, 15, navy, true))
                                val details = "श्रेणी: " + category +
                                    "\nस्थिति: " + ticketStatus +
                                    (if (tracking.isNotBlank() && tracking != "null") "\nTracking ID: " + tracking else "") +
                                    "\nशिकायत: " + ticket.optString("message") +
                                    (if (ticket.optString("resolution_note").isNotBlank() && ticket.optString("resolution_note") != "null") "\nOwner का जवाब: " + ticket.optString("resolution_note") else "")
                                card.addView(makeText(details, 13, muted, false).apply { setPadding(0, dp(7), 0, dp(8)) })

                                if (ownerMode && ticketStatus != "RESOLVED" && ticketStatus != "REJECTED") {
                                    val review = Button(this@MainActivity).apply {
                                        text = "जाँच में रखें"
                                        setOnClickListener { updateSupportTicket(id, "IN_REVIEW", "शिकायत की जाँच की जा रही है।", status) { loadComplaints() } }
                                    }
                                    val resolve = Button(this@MainActivity).apply {
                                        text = "समाधान दर्ज करें"
                                        setOnClickListener {
                                            val noteInput = EditText(this@MainActivity).apply {
                                                hint = "ग्राहक को दिया जाने वाला समाधान लिखें"
                                                minLines = 2
                                                inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE
                                            }
                                            AlertDialog.Builder(this@MainActivity)
                                                .setTitle("शिकायत का समाधान")
                                                .setView(noteInput)
                                                .setNegativeButton("रद्द", null)
                                                .setPositiveButton("समाधान सेव करें") { _, _ ->
                                                    val note = noteInput.text.toString().trim()
                                                    if (note.length < 3) {
                                                        status.text = "कृपया समाधान का स्पष्ट विवरण लिखें।"
                                                    } else {
                                                        updateSupportTicket(id, "RESOLVED", note, status) { loadComplaints() }
                                                    }
                                                }.show()
                                        }
                                    }
                                    val reject = Button(this@MainActivity).apply {
                                        text = "शिकायत अस्वीकार करें"
                                        setOnClickListener {
                                            val noteInput = EditText(this@MainActivity).apply {
                                                hint = "अस्वीकार करने का कारण लिखें"
                                                minLines = 2
                                                inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE
                                            }
                                            AlertDialog.Builder(this@MainActivity)
                                                .setTitle("शिकायत अस्वीकार करें")
                                                .setView(noteInput)
                                                .setNegativeButton("रद्द", null)
                                                .setPositiveButton("अस्वीकार करें") { _, _ ->
                                                    val note = noteInput.text.toString().trim()
                                                    if (note.length < 3) {
                                                        status.text = "कृपया अस्वीकार करने का कारण लिखें।"
                                                    } else {
                                                        updateSupportTicket(id, "REJECTED", note, status) { loadComplaints() }
                                                    }
                                                }.show()
                                        }
                                    }
                                    card.addView(review)
                                    card.addView(resolve)
                                    card.addView(reject)
                                }
                                list.addView(card, itemParams())
                            }
                        }
                    },
                    onFailure = { error -> status.text = error.message ?: "शिकायतें लोड नहीं हुईं।" }
                )
            }
        }

        if (!ownerMode) {
            val trackingInput = EditText(this).apply {
                hint = "NRK Tracking ID (वैकल्पिक)"
                isSingleLine = true
                inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS
                setPadding(dp(12), dp(12), dp(12), dp(12))
                background = rounded(white, 10)
            }
            page.addView(trackingInput, itemParams())

            val categories = listOf("BOOKING", "PICKUP", "DELIVERY", "PAYMENT", "DAMAGED_PARCEL", "OTHER")
            val categoryPicker = Spinner(this).apply {
                adapter = ArrayAdapter(this@MainActivity, android.R.layout.simple_spinner_dropdown_item, categories)
            }
            page.addView(categoryPicker, itemParams())

            val messageInput = EditText(this).apply {
                hint = "समस्या का पूरा विवरण लिखें (कम-से-कम 10 अक्षर)"
                minLines = 4
                maxLines = 7
                gravity = Gravity.TOP
                inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE
                setPadding(dp(12), dp(12), dp(12), dp(12))
                background = rounded(white, 10)
            }
            page.addView(messageInput, itemParams())

            val submit = Button(this).apply {
                text = "शिकायत दर्ज करें"
                setTextColor(white)
                backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
                setOnClickListener {
                    val message = messageInput.text.toString().trim()
                    val tracking = trackingInput.text.toString().trim().uppercase()
                    if (message.length < 10 || message.length > 1000) {
                        status.text = "शिकायत का विवरण 10 से 1000 अक्षरों के बीच लिखें।"
                        return@setOnClickListener
                    }
                    if (tracking.isNotBlank() && !tracking.matches(Regex("^NRK-\\d{4}-\\d{6}$"))) {
                        status.text = "Tracking ID का प्रारूप सही नहीं है।"
                        return@setOnClickListener
                    }
                    isEnabled = false
                    status.text = "शिकायत दर्ज की जा रही है..."
                    val body = JSONObject()
                        .put("category", categories[categoryPicker.selectedItemPosition])
                        .put("message", message)
                    if (tracking.isNotBlank()) body.put("trackingId", tracking)
                    ApiClient.request("support/complaints", method = "POST", accessToken = accessToken, body = body) { result ->
                        isEnabled = true
                        result.fold(
                            onSuccess = { response ->
                                status.text = "Ticket ID: " + response.optInt("ticketId") + " — शिकायत दर्ज हो गई।"
                                messageInput.text.clear()
                                trackingInput.text.clear()
                                loadComplaints()
                            },
                            onFailure = { error -> status.text = error.message ?: "शिकायत दर्ज नहीं हुई।" }
                        )
                    }
                }
            }
            page.addView(submit, itemParams())
        }

        val refresh = Button(this).apply {
            text = "शिकायतें Refresh करें"
            setOnClickListener { loadComplaints() }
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
        loadComplaints()
    }

    private fun updateSupportTicket(
        ticketId: Int,
        statusValue: String,
        note: String,
        statusView: TextView,
        refresh: () -> Unit
    ) {
        if (accessToken.isNullOrBlank()) {
            statusView.text = "Owner लॉगिन जरूरी है।"
            return
        }
        statusView.text = "शिकायत अपडेट हो रही है..."
        val body = JSONObject()
            .put("status", statusValue)
            .put("resolutionNote", note)
        ApiClient.request(
            "support/owner/complaints/" + ticketId,
            method = "PATCH",
            accessToken = accessToken,
            body = body
        ) { result ->
            result.fold(
                onSuccess = {
                    statusView.text = "Ticket #" + ticketId + " अपडेट हो गया।"
                    refresh()
                },
                onFailure = { error -> statusView.text = error.message ?: "शिकायत अपडेट नहीं हुई।" }
            )
        }
    }

    private fun showTrackingPage() {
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
        page.addView(
            makeText("अपना NRK Tracking ID दर्ज करें", 17, navy, true).apply {
                setPadding(0, dp(22), 0, dp(10))
            }
        )

        val trackingInput = EditText(this).apply {
            hint = "NRK-2026-000001"
            isSingleLine = true
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS
            filters = arrayOf(InputFilter.LengthFilter(15))
            setPadding(dp(12), dp(12), dp(12), dp(12))
            background = rounded(white, 10)
        }
        page.addView(trackingInput, itemParams())

        val resultText = makeText(
            "Tracking जानकारी देखने के लिए Tracking ID दर्ज करें।",
            14, muted, false
        ).apply {
            setPadding(dp(12), dp(16), dp(12), dp(16))
            background = rounded(white, 10)
        }
        val trackButton = Button(this).apply {
            text = "पार्सल की स्थिति देखें"
            setTextColor(white)
            backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
        }
        trackButton.setOnClickListener {
            val trackingId = trackingInput.text.toString().trim().uppercase()
            if (!trackingId.matches(Regex("^NRK-\\d{4}-\\d{6}$"))) {
                resultText.text = "कृपया सही NRK Tracking ID दर्ज करें।"
                return@setOnClickListener
            }
            trackButton.isEnabled = false
            resultText.text = "जानकारी प्राप्त की जा रही है..."
            ApiClient.request("parcels/track/$trackingId") { response ->
                trackButton.isEnabled = true
                resultText.text = response.fold(
                    onSuccess = { json ->
                        val parcel = json.optJSONObject("parcel")
                        if (parcel == null) {
                            "Tracking जानकारी उपलब्ध नहीं है।"
                        } else {
                            val lines = mutableListOf(
                                "Tracking ID: ${parcel.optString("tracking_id")}",
                                "वर्तमान स्थिति: ${parcel.optString("status")}",
                                "बुकिंग तारीख: ${parcel.optString("created_at")}",
                                "",
                                "पार्सल की गतिविधियाँ:"
                            )
                            val events = json.optJSONArray("events")
                            if (events != null) {
                                for (index in 0 until events.length()) {
                                    val event = events.optJSONObject(index) ?: continue
                                    lines.add("• ${event.optString("event_type")} — ${event.optString("description")}")
                                    val time = event.optString("created_at")
                                    if (time.isNotBlank()) lines.add("  $time")
                                }
                            }
                            lines.joinToString("\n")
                        }
                    },
                    onFailure = { error ->
                        error.message ?: "अभी Tracking जानकारी नहीं मिल सकी।"
                    }
                )
            }
        }
        page.addView(trackButton, itemParams())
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
