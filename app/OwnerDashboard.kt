package com.najakat.express

import android.content.Context
import android.graphics.Color
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

class OwnerDashboard(context: Context) : LinearLayout(context) {

    init {
        orientation = VERTICAL
        setPadding(24, 30, 24, 30)
        setBackgroundColor(Color.rgb(8, 25, 55))

        val title = TextView(context)
        title.text = "👑 NAJAKAT EXPRESS"
        title.textSize = 26f
        title.setTextColor(Color.rgb(255, 215, 0))
        title.gravity = Gravity.CENTER
        addView(title)

        val subtitle = TextView(context)
        subtitle.text = "OWNER DASHBOARD"
        subtitle.textSize = 20f
        subtitle.setTextColor(Color.WHITE)
        subtitle.gravity = Gravity.CENTER
        subtitle.setPadding(0, 25, 0, 25)
        addView(subtitle)

        val menuItems = listOf(
            "Customer Management",
            "Seller Management",
            "Delivery Partner Management",
            "Parcel Management",
            "Payments & Reports",
            "Complaints",
            "Settings"
        )

        menuItems.forEach { item ->
            val button = Button(context)
            button.text = item
            addView(button)
        }
    }
}