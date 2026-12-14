package com.najakat.express

import android.app.Activity
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast

class MainActivity : Activity() {
    private val wine = Color.rgb(127, 38, 59)
    private val ink = Color.rgb(40, 35, 37)
    private val muted = Color.rgb(112, 103, 106)
    private val paper = Color.rgb(250, 247, 246)

    private data class Dashboard(
        val title: String,
        val subtitle: String,
        val metrics: List<Pair<String, String>>,
        val section: String,
        val items: List<Pair<String, String>>,
        val actions: List<String>
    )

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = Color.rgb(127, 38, 59)
        window.navigationBarColor = Color.WHITE
        window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
        setContentView(createScreen(dashboardFor(BuildConfig.APP_ROLE)))
    }

    private fun dashboardFor(role: String): Dashboard = when (role) {
        "owner" -> Dashboard(
            "Owner Dashboard",
            "आपके business का एक नज़र में हाल",
            listOf("आज के orders" to "24", "कुल बिक्री" to "₹18,450", "Active sellers" to "12"),
            "आज की गतिविधि",
            listOf("नए orders" to "8 orders पुष्टि की प्रतीक्षा में", "Delivery" to "6 orders रास्ते में", "Sellers" to "2 seller profiles समीक्षा में"),
            listOf("Orders देखें", "Seller सूची", "Reports")
        )
        "seller" -> Dashboard(
            "Seller Dashboard",
            "अपने orders और products संभालें",
            listOf("नए orders" to "5", "तैयार करने हैं" to "3", "आज की बिक्री" to "₹4,250"),
            "नए orders",
            listOf("Order #NE-1042" to "2 items · ₹850 · पुष्टि बाकी", "Order #NE-1041" to "1 item · ₹1,200 · तैयार करें", "Order #NE-1039" to "3 items · ₹640 · तैयार करें"),
            listOf("Orders संभालें", "Products", "दुकान की जानकारी")
        )
        "delivery" -> Dashboard(
            "Delivery Partner",
            "आपकी आज की delivery सूची",
            listOf("नए tasks" to "3", "पूरी हुईं" to "7", "आज की कमाई" to "₹980"),
            "आपके delivery tasks",
            listOf("Order #NE-1042" to "Pickup: Najakat Store · Customer: A. Khan", "Order #NE-1040" to "Pickup: City Market · Customer: S. Ali", "Order #NE-1038" to "Pickup: Central Shop · Customer: R. Das"),
            listOf("Tasks देखें", "आज की कमाई", "मदद")
        )
        else -> Dashboard(
            "Najakat Express",
            "आपकी पसंद, आपके दरवाज़े तक",
            listOf("लोकप्रिय" to "नए arrivals", "तेज़ delivery" to "चुनिंदा शहर", "सहायता" to "हम आपके साथ"),
            "आपके लिए",
            listOf("नए arrivals" to "इस हफ्ते के नए products देखें", "लोकप्रिय products" to "ग्राहकों की पसंदीदा चीज़ें", "आपके orders" to "अपने order का status देखें"),
            listOf("Products देखें", "मेरे orders", "मदद")
        )
    }

    private fun createScreen(data: Dashboard): View {
        val scroll = ScrollView(this).apply {
            setBackgroundColor(paper)
            isFillViewport = true
        }
        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(20), dp(20), dp(28))
        }
        scroll.addView(page)

        page.addView(label("NAJAKAT EXPRESS", 13, wine, true))
        page.addView(label(data.title, 28, ink, true, top = 8))
        page.addView(label(data.subtitle, 15, muted, false, top = 6, bottom = 20))

        val metrics = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
        }
        data.metrics.forEach { (name, value) ->
            val card = cardColumn()
            card.addView(label(name, 12, muted, false))
            card.addView(label(value, 19, ink, true, top = 8))
            metrics.addView(card, LinearLayout.LayoutParams(0, dp(91), 1f).apply {
                marginEnd = dp(8)
            })
        }
        page.addView(metrics)
        page.addView(label(data.section, 19, ink, true, top = 26, bottom = 10))

        data.items.forEach { (title, description) ->
            val item = cardColumn().apply {
                setPadding(dp(16), dp(14), dp(16), dp(14))
            }
            item.addView(label(title, 15, ink, true))
            item.addView(label(description, 13, muted, false, top = 5))
            page.addView(item, LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply {
                bottomMargin = dp(9)
            })
        }

        page.addView(label("जल्दी पहुँचें", 19, ink, true, top = 18, bottom = 8))
        data.actions.forEach { action ->
            val button = Button(this).apply {
                text = action
                isAllCaps = false
                textSize = 15f
                setTextColor(wine)
                background = rounded(Color.WHITE, 12)
                setOnClickListener {
                    Toast.makeText(
                        this@MainActivity,
                        "यह demo screen है। $action सुविधा आगे जोड़ी जाएगी।",
                        Toast.LENGTH_SHORT
                    ).show()
                }
            }
            page.addView(button, LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                dp(52)
            ).apply {
                bottomMargin = dp(8)
            })
        }
        page.addView(
            label(
                "Demo version · जानकारी उदाहरण के लिए है",
                12,
                muted,
                false,
                top = 12
            ).apply { gravity = Gravity.CENTER_HORIZONTAL }
        )
        return scroll
    }

    private fun cardColumn() = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(12), dp(12), dp(12), dp(12))
        background = rounded(Color.WHITE, 14)
    }

    private fun label(
        text: String,
        size: Int,
        color: Int,
        bold: Boolean,
        top: Int = 0,
        bottom: Int = 0
    ) = TextView(this).apply {
        this.text = text
        textSize = size.toFloat()
        setTextColor(color)
        if (bold) setTypeface(typeface, Typeface.BOLD)
        setPadding(0, dp(top), 0, dp(bottom))
    }

    private fun rounded(color: Int, radius: Int) = GradientDrawable().apply {
        setColor(color)
        cornerRadius = dp(radius).toFloat()
    }

    private fun dp(value: Int): Int =
        (value * resources.displayMetrics.density).toInt()
}
