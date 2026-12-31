package com.najakat.express

import android.app.Activity
import android.app.AlertDialog
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import org.json.JSONObject

/**
 * Live customer catalog and cart UI. Product data and totals always come from the API.
 * Checkout is intentionally not exposed until its transactional backend is implemented.
 */
internal class CustomerCatalogScreen(
    private val activity: Activity,
    private val accessToken: String,
    private val onBack: () -> Unit
) {
    private val navy = Color.rgb(15, 31, 58)
    private val gold = Color.rgb(205, 166, 74)
    private val muted = Color.rgb(105, 112, 125)
    private val pageColor = Color.rgb(246, 247, 250)

    fun show() = loadCatalog()

    private fun loadCatalog(query: String = "", offset: Int = 0, category: String = "") {
        val path = buildString {
            append("catalog/products?limit=20&offset=").append(offset)
            if (query.isNotBlank()) append("&q=").append(java.net.URLEncoder.encode(query, "UTF-8"))
            if (category.isNotBlank()) append("&category=").append(java.net.URLEncoder.encode(category, "UTF-8"))
        }
        ApiClient.request(path, accessToken = null) { result ->
            result.onSuccess { response ->
                val products = response.optJSONArray("products")
                renderCatalog(products, query, offset, category, response.optJSONObject("pagination"))
            }.onFailure { showError("कैटलॉग लोड नहीं हुआ", it.message ?: "सर्वर से संपर्क नहीं हो सका।") }
        }
    }

    private fun renderCatalog(products: org.json.JSONArray?, query: String, offset: Int, category: String, pagination: JSONObject?) {
        val page = page("Product Catalog")
        val search = EditText(activity).apply {
            hint = "उत्पाद खोजें"
            setSingleLine(true)
            setText(query)
            setPadding(dp(14), dp(10), dp(14), dp(10))
            background = rounded(Color.WHITE, 10)
        }
        page.addView(search, itemParams())
        val searchButton = button("खोजें") { loadCatalog(search.text.toString().trim(), 0, category) }
        page.addView(searchButton, itemParams())
        val categories = linkedMapOf("" to "सभी श्रेणियाँ", "GROCERY_PACKAGED" to "पैकेट वाला किराना", "SPICES" to "मसाले", "PERSONAL_CARE" to "पर्सनल केयर", "HOME_CLEANING" to "घर की सफाई", "STATIONERY" to "स्टेशनरी", "MOBILE_ACCESSORIES" to "मोबाइल एक्सेसरीज़", "ELECTRONICS_ACCESSORIES" to "इलेक्ट्रॉनिक्स एक्सेसरीज़", "HARDWARE" to "हार्डवेयर", "KITCHEN_UTENSILS" to "रसोई के बर्तन", "CLOTHING" to "कपड़े", "FOOTWEAR" to "जूते-चप्पल", "HOME_LIVING" to "होम लिविंग", "BOOKS" to "किताबें", "TOYS" to "खिलौने", "OTHER" to "अन्य")
        page.addView(button("श्रेणी: " + (categories[category] ?: "सभी श्रेणियाँ")) {
            val keys = categories.keys.toList()
            AlertDialog.Builder(activity).setTitle("उत्पाद की श्रेणी चुनें")
                .setItems(categories.values.toTypedArray()) { _, which -> loadCatalog(search.text.toString().trim(), 0, keys[which]) }
                .show()
        }, itemParams())
        page.addView(button("मेरा Cart देखें") { loadCart() }, itemParams())
        val total = pagination?.optInt("total", products?.length() ?: 0) ?: (products?.length() ?: 0)
        val shown = products?.length() ?: 0
        page.addView(label("कुल $total उत्पाद • ${if (shown == 0) 0 else offset + 1}–${offset + shown} दिख रहे हैं"))

        if (products == null || products.length() == 0) {
            page.addView(label("अभी कोई मंजूर और स्टॉक में उपलब्ध उत्पाद नहीं है। दुकानदार के उत्पाद Owner की मंजूरी के बाद ही यहाँ दिखेंगे।"))
        } else {
            for (index in 0 until products.length()) {
                val product = products.optJSONObject(index) ?: continue
                val card = LinearLayout(activity).apply {
                    orientation = LinearLayout.VERTICAL
                    setPadding(dp(15), dp(14), dp(15), dp(14))
                    background = rounded(Color.WHITE, 12)
                    elevation = dp(2).toFloat()
                }
                card.addView(text(product.optString("name"), 17, navy, true))
                card.addView(text(product.optString("description"), 13, muted, false))
                val rupees = product.optLong("pricePaise", 0L) / 100.0
                card.addView(text("कीमत: ₹" + String.format(java.util.Locale.ROOT, "%.2f", rupees), 15, navy, true))
                card.addView(text("वजन: " + product.optInt("weightGrams") + " ग्राम  •  स्टॉक: " + product.optInt("stockQuantity"), 13, muted, false))
                val seller = product.optString("sellerName")
                if (seller.isNotBlank()) card.addView(text("दुकानदार: $seller", 13, muted, false))
                card.addView(button("Cart में जोड़ें") {
                    addToCart(product.optInt("id"), product.optString("name"))
                })
                page.addView(card, itemParams())
            }
        }
        val hasMore = pagination?.optBoolean("hasMore", offset + shown < total) ?: (offset + shown < total)
        val navigation = LinearLayout(activity).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
        }
        val previous = button("पिछला पेज") { loadCatalog(query, (offset - 20).coerceAtLeast(0), category) }
        previous.isEnabled = offset > 0
        navigation.addView(previous, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
        val next = button("अगला पेज") { loadCatalog(query, offset + 20, category) }
        next.isEnabled = hasMore
        navigation.addView(next, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
        page.addView(navigation, itemParams())
        page.addView(button("मुख्य पेज पर वापस जाएँ", onBack), itemParams())
        activity.setContentView(wrap(page))
    }

    private fun addToCart(productId: Int, name: String) {
        if (productId <= 0) return showError("उत्पाद उपलब्ध नहीं", "इस उत्पाद की सही जानकारी नहीं मिली।")
        val body = JSONObject().put("productId", productId).put("quantity", 1)
        ApiClient.request("customer/cart/items", "POST", accessToken, body) { result ->
            result.onSuccess {
                AlertDialog.Builder(activity)
                    .setTitle("Cart अपडेट हुआ")
                    .setMessage("$name Cart में जोड़ दिया गया।")
                    .setPositiveButton("Cart देखें") { _, _ -> loadCart() }
                    .setNegativeButton("जारी रखें", null)
                    .show()
            }.onFailure { showError("Cart में नहीं जुड़ा", it.message ?: "कृपया दोबारा कोशिश करें।") }
        }
    }

    private fun loadCart() {
        ApiClient.request("customer/cart", accessToken = accessToken) { result ->
            result.onSuccess { response -> renderCart(response.optJSONObject("cart")) }
                .onFailure { showError("Cart नहीं खुला", it.message ?: "कृपया दोबारा कोशिश करें।") }
        }
    }

    private fun renderCart(cart: JSONObject?) {
        val page = page("मेरा Cart")
        if (cart == null) {
            page.addView(label("Cart की जानकारी उपलब्ध नहीं है।"))
        } else {
            val items = cart.optJSONArray("items")
            if (items == null || items.length() == 0) {
                page.addView(label("आपका Cart खाली है।"))
            } else {
                for (index in 0 until items.length()) {
                    val item = items.optJSONObject(index) ?: continue
                    val card = LinearLayout(activity).apply {
                        orientation = LinearLayout.VERTICAL
                        setPadding(dp(14), dp(12), dp(14), dp(12))
                        background = rounded(Color.WHITE, 10)
                    }
                    card.addView(text(item.optString("name"), 15, navy, true))
                    val quantity = item.optInt("quantity")
                    val unitPricePaise = item.optLong("unitPricePaise", -1L)
                    val lineTotalPaise = item.optLong("lineTotalPaise", -1L)
                    if (unitPricePaise >= 0L) {
                        val unitPrice = unitPricePaise / 100.0
                        card.addView(text(
                            "प्रति इकाई: ₹" + String.format(java.util.Locale.ROOT, "%.2f", unitPrice),
                            13, muted, false
                        ))
                    } else {
                        card.addView(text("कीमत उपलब्ध नहीं", 13, Color.RED, true))
                    }
                    card.addView(text("मात्रा: $quantity", 13, muted, false))
                    if (lineTotalPaise >= 0L) {
                        val lineTotal = lineTotalPaise / 100.0
                        card.addView(text(
                            "इस सामान का कुल: ₹" + String.format(java.util.Locale.ROOT, "%.2f", lineTotal),
                            14, navy, true
                        ))
                    }
                    val available = item.optBoolean("available") && item.optBoolean("quantityAvailable")
                    card.addView(text(if (available) "उपलब्ध" else "स्टॉक/उत्पाद की जाँच जरूरी", 13, if (available) Color.rgb(30, 120, 70) else Color.RED, true))
                    val productId = item.optInt("productId")
                    card.addView(button("मात्रा बदलें") { editQuantity(productId, item.optInt("quantity")) })
                    card.addView(button("हटाएँ") { removeItem(productId) })
                    page.addView(card, itemParams())
                }
            }
            val subtotal = cart.optLong("subtotalPaise", 0L) / 100.0
            page.addView(text("कुल: ₹" + String.format(java.util.Locale.ROOT, "%.2f", subtotal), 17, navy, true))
            if (cart.optBoolean("hasUnavailableItems")) {
                page.addView(label("कुछ सामान उपलब्ध नहीं है या स्टॉक से अधिक है। ऐसे सामान का मूल्य कुल में शामिल नहीं है। आगे बढ़ने से पहले Cart ठीक करें।"))
            }
            if (items != null && items.length() > 0) {
                page.addView(button("पूरा Cart खाली करें") {
                    AlertDialog.Builder(activity)
                        .setTitle("पूरा Cart खाली करें?")
                        .setMessage("Cart के सभी सामान हट जाएँगे। यह कार्रवाई वापस नहीं होगी।")
                        .setNegativeButton("रहने दें", null)
                        .setPositiveButton("हाँ, Cart खाली करें") { _, _ -> clearCart() }
                        .show()
                }, itemParams())
            }
            page.addView(button("कीमत और स्टॉक फिर से जाँचें") { loadCart() }, itemParams())
            page.addView(label("ऑर्डर बनाने से पहले कीमत और स्टॉक सर्वर से फिर जाँचें। Checkout अभी तैयार किया जा रहा है; अभी कोई भुगतान या ऑर्डर नहीं बनाया जाएगा।"))
        }
        page.addView(button("कैटलॉग पर वापस जाएँ") { loadCatalog() }, itemParams())
        activity.setContentView(wrap(page))
    }

    private fun clearCart() {
        ApiClient.request("customer/cart/items", "DELETE", accessToken) { result ->
            result.onSuccess { response ->
                val removed = response.optInt("removedCount", 0)
                AlertDialog.Builder(activity)
                    .setTitle("Cart खाली हो गया")
                    .setMessage("$removed सामान हटाए गए।")
                    .setPositiveButton("ठीक है") { _, _ -> loadCart() }
                    .show()
            }.onFailure {
                showError("Cart खाली नहीं हुआ", it.message ?: "कृपया दोबारा कोशिश करें।")
            }
        }
    }

    private fun editQuantity(productId: Int, current: Int) {
        val input = EditText(activity).apply {
            inputType = android.text.InputType.TYPE_CLASS_NUMBER
            setText(current.toString())
            selectAll()
        }
        AlertDialog.Builder(activity)
            .setTitle("नई मात्रा (1–99)")
            .setView(input)
            .setNegativeButton("रद्द", null)
            .setPositiveButton("सेव करें") { _, _ ->
                val quantity = input.text.toString().toIntOrNull()
                if (quantity == null || quantity !in 1..99) {
                    showError("गलत मात्रा", "मात्रा 1 से 99 के बीच रखें।")
                } else {
                    ApiClient.request("customer/cart/items/$productId", "PATCH", accessToken,
                        JSONObject().put("quantity", quantity)) { result ->
                        result.onSuccess { loadCart() }
                            .onFailure { showError("मात्रा नहीं बदली", it.message ?: "स्टॉक जाँचें।") }
                    }
                }
            }.show()
    }

    private fun removeItem(productId: Int) {
        ApiClient.request("customer/cart/items/$productId", "DELETE", accessToken) { result ->
            result.onSuccess { loadCart() }
                .onFailure { showError("उत्पाद नहीं हटा", it.message ?: "कृपया दोबारा कोशिश करें।") }
        }
    }

    private fun page(title: String) = LinearLayout(activity).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(18), dp(18), dp(18), dp(26))
        addView(text("NAJAKAT EXPRESS", 20, navy, true))
        addView(text(title, 17, gold, true))
    }

    private fun wrap(content: LinearLayout) = ScrollView(activity).apply {
        setBackgroundColor(pageColor)
        isFillViewport = true
        addView(content)
    }

    private fun button(value: String, action: () -> Unit) = Button(activity).apply {
        text = value
        setTextColor(Color.WHITE)
        backgroundTintList = android.content.res.ColorStateList.valueOf(navy)
        setOnClickListener { action() }
    }

    private fun label(value: String) = text(value, 14, muted, false).apply {
        setPadding(dp(5), dp(12), dp(5), dp(12))
    }

    private fun text(value: String, size: Int, color: Int, bold: Boolean) =
        TextView(activity).apply {
            text = value
            textSize = size.toFloat()
            setTextColor(color)
            if (bold) setTypeface(typeface, Typeface.BOLD)
            setPadding(0, dp(5), 0, dp(5))
        }

    private fun rounded(color: Int, radius: Int) = GradientDrawable().apply {
        setColor(color)
        cornerRadius = dp(radius).toFloat()
    }

    private fun itemParams() = LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT,
        LinearLayout.LayoutParams.WRAP_CONTENT
    ).apply { bottomMargin = dp(10) }

    private fun dp(value: Int) = (value * activity.resources.displayMetrics.density).toInt()

    private fun showError(title: String, message: String) {
        AlertDialog.Builder(activity).setTitle(title).setMessage(message)
            .setPositiveButton("ठीक है", null).show()
    }
}
