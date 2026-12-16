
        
package com.najakat.express

import android.app.Activity
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.view.Gravity
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

class MainActivity : Activity() {

    private val navy = Color.rgb(15, 31, 58)
    private val gold = Color.rgb(205, 166, 74)
    private val white = Color.WHITE
    private val backgroundColor = Color.rgb(246, 247, 250)
    private val muted = Color.rgb(105, 112, 125)

    private data class ScreenInfo(
        val title: String,
        val subtitle: String,
        val sections: List<Pair<String, String>>
    )

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = navy
        window.navigationBarColor = navy
        setContentView(createScreen(getScreenInfo(BuildConfig.APP_ROLE)))
    }

    private fun getScreenInfo(role: String): ScreenInfo {
        return when (role.lowercase()) {
            "owner" -> ScreenInfo(
                "OWNER APP",
                "NAJAKAT EXPRESS कंपनी का प्रबंधन",
                listOf(
                    "Parcel Management" to "कंपनी के सभी पार्सल का प्रबंधन।",
                    "Hub Management" to "पार्सल प्राप्ति, स्कैनिंग, वजन और छँटाई।",
                    "Seller Management" to "Seller और पते की जाँच।",
                    "Delivery Management" to "Delivery Partner और कार्यों का प्रबंधन।",
                    "Payments & Reports" to "Cash, UPI, कमीशन और भुगतान का हिसाब।",
                    "Owner AI Manager" to "Owner के लिए अलग AI प्रबंधन सुविधा।"
                )
            )

            "seller" -> ScreenInfo(
                "SELLER APP",
                "अपने पार्सल और दुकान का प्रबंधन करें",
                listOf(
                    "Seller Registration" to "दुकान या घर से रजिस्ट्रेशन।",
                    "Pickup Address" to "अपना Pickup पता दर्ज करें।",
                    "Parcel Booking" to "पार्सल की जानकारी दर्ज करें।",
                    "Packing & Weight" to "पैकिंग और वजन की जानकारी।",
                    "Parcel Tracking" to "NRK Tracking ID से स्थिति देखें।",
                    "Payments" to "कमीशन और भुगतान का हिसाब।",
                    "Seller Tutor" to "हिंदी और उर्दू प्रशिक्षण।"
                )
            )

            "delivery" -> ScreenInfo(
                "DELIVERY APP",
                "NAJAKAT EXPRESS Delivery Partner",
                listOf(
                    "My Delivery Tasks" to "आपको दिए गए पार्सल और कार्य।",
                    "Pickup Verification" to "Pickup के समय पार्सल की जाँच।",
                    "Hub Scanning" to "हब पर पार्सल जमा और स्कैन करें।",
                    "Delivery Verification" to "OTP से डिलीवरी की पुष्टि।",
                    "Delivery History" to "पूरे किए गए डिलीवरी कार्य।",
                    "My Earnings" to "डिलीवरी भुगतान का हिसाब।",
                    "Help & Support" to "समस्या होने पर सहायता।"
                )
            )

            else -> ScreenInfo(
                "CUSTOMER APP",
                "आपका पार्सल, आपकी सुविधा",
                listOf(
                    "Book a Parcel" to "अपने पार्सल की बुकिंग करें।",
                    "Parcel Tracking" to "NRK Tracking ID से स्थिति देखें।",
                    "Pickup & Delivery" to "Pickup और Delivery की जानकारी।",
                    "Payment" to "Cash और UPI भुगतान।",
                    "Booking History" to "पुरानी बुकिंग का रिकॉर्ड।",
                    "Help & Support" to "पार्सल से जुड़ी सहायता।"
                )
            )
        }
    }

    private fun createScreen(info: ScreenInfo): android.view.View {
        val scroll = ScrollView(this).apply {
            setBackgroundColor(backgroundColor)
            isFillViewport = true
        }

        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(22), dp(20), dp(30))
        }

        scroll.addView(page)

        val header = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(dp(18), dp(25), dp(18), dp(25))
            background = rounded(navy, 18)
        }

        header.addView(makeText("♛", 35, gold, true, Gravity.CENTER))
        header.addView(makeText("ROYAL NI", 24, white, true, Gravity.CENTER))
        header.addView(makeText("NAJAKAT EXPRESS", 17, gold, true, Gravity.CENTER))
        header.addView(
            makeText(info.title, 22, white, true, Gravity.CENTER).apply {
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

        page.addView(
            makeText(info.subtitle, 15, muted, false, Gravity.CENTER).apply {
                setPadding(0, dp(18), 0, dp(18))
            }
        )

        page.addView(
            makeText("PARCEL DELIVERY SERVICES", 16, navy, true).apply {
                setPadding(0, dp(5), 0, dp(12))
            }
        )

        info.sections.forEachIndexed { index, section ->
            val card = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(dp(16), dp(15), dp(16), dp(15))
                background = rounded(white, 14)
            }

            card.addView(makeText("${index + 1}. ${section.first}", 16, navy, true))

            card.addView(
                makeText(section.second, 14, muted, false).apply {
                    setPadding(0, dp(7), 0, 0)
                }
            )

            page.addView(
                card,
                LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                ).apply {
                    bottomMargin = dp(10)
                }
            )
        }

        val notice = makeText(
            "प्रारंभिक ऐप स्क्रीन। बुकिंग, भुगतान, लाइव ट्रैकिंग और अन्य सुविधाएँ Backend जुड़ने के बाद काम करेंगी।",
            13,
            muted,
            false,
            Gravity.CENTER
        )

        notice.setPadding(dp(8), dp(18), dp(8), dp(8))
        page.addView(notice)

        return scroll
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
            if (bold) setTypeface(typeface, Typeface.BOLD)
        }
    }

    private fun rounded(color: Int, radius: Int): GradientDrawable {
        return GradientDrawable().apply {
            setColor(color)
            cornerRadius = dp(radius).toFloat()
        }
    }

    private fun dp(value: Int): Int {
        return (value * resources.displayMetrics.density).toInt()
    }
}
