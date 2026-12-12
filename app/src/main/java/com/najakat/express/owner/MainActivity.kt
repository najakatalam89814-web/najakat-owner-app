
package com.najakat.express.owner

import android.os.Bundle
import android.widget.LinearLayout
import android.widget.TextView
import android.view.Gravity
import android.graphics.Color
import androidx.activity.ComponentActivity

class MainActivity : ComponentActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val layout = LinearLayout(this)
        layout.orientation = LinearLayout.VERTICAL
        layout.gravity = Gravity.CENTER
        layout.setBackgroundColor(Color.rgb(10, 25, 55))
        layout.setPadding(24, 24, 24, 24)

        val title = TextView(this)
        title.text = "👑 NAJAKAT EXPRESS"
        title.textSize = 28f
        title.setTextColor(Color.rgb(255, 215, 100))
        title.gravity = Gravity.CENTER

        val subtitle = TextView(this)
        subtitle.text = "OWNER DASHBOARD"
        subtitle.textSize = 20f
        subtitle.setTextColor(Color.WHITE)
        subtitle.gravity = Gravity.CENTER

        val welcome = TextView(this)
        welcome.text = "Welcome to Your Business"
        welcome.textSize = 16f
        welcome.setTextColor(Color.WHITE)
        welcome.gravity = Gravity.CENTER

        layout.addView(title)
        layout.addView(subtitle)
        layout.addView(welcome)

        setContentView(layout)
    }
}
