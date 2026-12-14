package com.najakat.express

import android.os.Bundle
import android.widget.TextView
import android.widget.LinearLayout
import android.graphics.Color
import android.view.Gravity
import androidx.activity.ComponentActivity

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val layout = LinearLayout(this)
        layout.orientation = LinearLayout.VERTICAL
        layout.gravity = Gravity.CENTER
        layout.setBackgroundColor(Color.rgb(8, 25, 55))
        layout.setPadding(24, 24, 24, 24)

        val title = TextView(this)
        title.text = "👑 NAJAKAT EXPRESS"
        title.textSize = 28f
        title.setTextColor(Color.rgb(255, 215, 0))
        title.gravity = Gravity.CENTER

        val subtitle = TextView(this)
        subtitle.text = "OWNER APP\n\nWelcome, Owner!"
        subtitle.textSize = 20f
        subtitle.setTextColor(Color.WHITE)
        subtitle.gravity = Gravity.CENTER

        layout.addView(title)
        layout.addView(subtitle)

        setContentView(layout)
    }
}