# NAJAKAT EXPRESS — चारों Android ऐप का फोन पर परीक्षण

यह सूची Debug/Test APK के लिए है। CI में सफल build का अर्थ यह नहीं है कि सभी सुविधाएँ वास्तविक फोन पर या production में चालू हैं।

## वर्तमान परीक्षण APK
- Build: 53054322404
- Source commit: fb72faa5a53b33854bda343ce0fa7e5d5d1c7fd4
- प्रकार: Debug/Test; production-signed release नहीं
- API origin: https://najakat-express-api-free-test.onrender.com
- यह Render Free test service है; सो सकती है और इसका स्थानीय filesystem स्थायी नहीं है। इसमें असली ग्राहक, parcel या payment डेटा न डालें।

## फोन पर सुरक्षित शुरुआत
1. APK केवल अपने परीक्षण Android फोन पर install करें। Android यदि unknown-app installation की अनुमति माँगे तो केवल उसी file manager/browser के लिए अस्थायी अनुमति दें जिससे APK खोली जा रही है।
2. पहले OWNER ऐप खोलें। यदि test server सो रहा हो तो पहली request में देर या असफलता हो सकती है; कुछ देर बाद health/login फिर जाँचें।
3. केवल test accounts और नकली parcel विवरण इस्तेमाल करें। असली OTP, Aadhaar, बैंक/UPI विवरण या ग्राहक डेटा न डालें।
4. एक ऐप में login, logout और वापस login जाँचें। फिर दूसरे role वाले ऐप में अलग test account से जाँचें।
5. कोई वास्तविक भुगतान न करें। CASH/UPI QR स्क्रीन दिखना payment settlement का प्रमाण नहीं है।

## चारों ऐप के परीक्षण बिंदु

### OWNER
- Login केवल Owner account से सफल हो।
- Dashboard और parcel सूची खुलें; खाली सूची को error न समझें।
- Pending Seller और Delivery Partner आवेदन दिखें।
- Seller/Delivery approval या rejection केवल Owner कर सके।
- Parcel assignment केवल सक्रिय/approved Delivery Partner को हो।
- Hub receipt/dispatch scan में tracking ID, वजन और package condition आवश्यक हों।
- Support queue, audit log और payment summary केवल Owner को दिखें।
- गलत role/token से Owner endpoints खुलने न पाएं।

### CUSTOMER
- Registration/login और profile स्क्रीन खुलें।
- Pickup और delivery के लिए अनुमत Purnia district blocks चुने जा सकें।
- Parcel booking में आवश्यक जानकारी validate हो।
- Tracking ID और parcel status दिखें।
- दूसरे ग्राहक का निजी parcel विवरण न दिखे।
- Payment status को verified server response के बिना PAID न दिखाया जाए।

### SELLER
- Seller registration application PENDING रहे जब तक Owner मंजूरी न दे।
- Pending Seller को operational login/booking अधिकार न मिलें।
- Owner approval के बाद ही account active हो।
- Seller केवल अपने orders/parcels और अपने support cases देखे।
- किसी दूसरे Seller का data access न हो।

### DELIVERY
- Delivery Partner registration Owner approval तक PENDING रहे।
- केवल उसी Partner को assigned parcels दिखें।
- Pickup/hub scan में आवश्यक validation लागू हो।
- Delivery confirmation में सही, समय-सीमा के भीतर OTP ही स्वीकार हो।
- गलत OTP, expired OTP और दूसरे Partner के parcel को reject किया जाए।

## परिणाम लिखने का तरीका
हर बिंदु के सामने PASS / FAIL / NOT TESTED लिखें। FAIL होने पर ऐप का नाम, स्क्रीन का नाम, दिखा हुआ error और Android version लिखें। Password, OTP, Aadhaar, UPI PIN, JWT token या निजी ग्राहक जानकारी screenshot में साझा न करें।

## अभी production release रोकने वाले प्रमुख बिंदु
- वास्तविक फोन पर चारों apps का end-to-end परीक्षण।
- स्थायी production database, encrypted off-site backup और restore test।
- Production HTTPS backend और अलग production API URL।
- Permanent Android signing keystore और protected release secrets।
- UPI payment verification/reconciliation; केवल QR display पर्याप्त नहीं।
- OTP/SMS provider, pricing और Owner की स्पष्ट मंजूरी।
- Privacy, security और operational review।
- Incomplete/placeholder screens की जाँच और उन्हें पूरा करना या launch से हटाना।

## Booking और कीमत की सही जाँच

- सामान्य parcel booking API अभी **बुकिंग अनुरोध** बनाती है। नया parcel पहले `QUOTE_PENDING` स्थिति में बनता है और शुरुआती quoted amount शून्य रहता है। इसे confirmed pickup, final fare या paid booking न समझें।
- ग्राहक को अंतिम किराया Owner की पुष्टि से पहले न दिखाएँ और न भुगतान माँगें। केवल tracking ID मिलना कीमत तय होने या Delivery Partner assign होने का प्रमाण नहीं है।
- Seller parcel request के लिए Seller account सक्रिय और Owner-approved होना चाहिए; pickup address और service area Owner-approved विवरण से मेल खाने चाहिए।
- Catalog/cart से सामान खरीदने वाला Customer Place Order flow अलग है। जब तक वास्तविक per-Seller shipping quote, atomic stock handling, cancellation/restock, parcel creation और payment reconciliation लागू व परीक्षणित न हों, Place Order को चालू न मानें।
- टेस्ट में अलग-अलग जाँचें: (1) quote-pending parcel request, (2) Owner द्वारा fare/assignment की जाँच, (3) payment status का server-side सत्यापन। किसी चरण को अगले चरण का विकल्प न मानें।

## किराया गणना की मौजूदा सीमा

- Owner ऐप में Pricing Settings से आधार शुल्क, प्रति किलोमीटर, प्रति किलो, handling, packaging और कंपनी commission की दरें दर्ज की जा सकती हैं। ये दरें Owner के नियंत्रण में रहती हैं।
- Owner parcel review स्क्रीन में दूरी किलोमीटर में स्वयं भरता है। Backend उसी दी गई दूरी और configured tariff से आंतरिक सुझाव निकालता है।
- यह अभी GPS से pickup/delivery coordinates लेकर route distance अपने-आप सत्यापित करने वाली सुविधा नहीं है। हाथ से भरी दूरी को GPS-verified न कहें।
- सुझाव ग्राहक को सीधे नहीं दिखता। Owner review, प्रस्ताव और अंतिम पुष्टि के बाद ही quote पक्का होता है।
- वास्तविक GPS/route-distance जोड़ने से पहले location permission, map/route provider, data privacy, network failure fallback और संभावित शुल्क की समीक्षा आवश्यक है। बिना Owner की स्पष्ट मंजूरी कोई paid map/route provider चालू न करें।

## सुरक्षा नियम
- Test APK को Play Store या वास्तविक ग्राहकों के लिए production release न मानें।
- Free test backend पर असली customer, payment या parcel records न डालें।
- किसी paid provider, live SMS, WhatsApp automation या production deployment को बिना Owner की स्पष्ट मंजूरी चालू न करें।

## Pickup/Delivery GPS की वर्तमान स्थिति

- Customer/Seller booking form में Pickup और Delivery का पता, गाँव/मोहल्ला, पोस्ट ऑफिस, प्रखंड और PIN लिया जाता है। मौजूदा Android manifest में केवल INTERNET permission है; location permission, runtime location request और GPS coordinates capture लागू नहीं हैं।
- Booking request में pickup latitude/longitude या delivery latitude/longitude भेजे जाने का प्रमाण नहीं मिला। इसलिए ऐप अभी GPS से सीधी दूरी भी नहीं निकाल सकता, और सड़क/route distance अपने-आप निकालना तो उपलब्ध नहीं है।
- PIN code या locality text को GPS coordinate अथवा वास्तविक सड़क दूरी का विकल्प न मानें। केवल PIN से दूरी का अनुमान लगाकर ग्राहक का किराया तय न करें।
- अगला implementation चरण: स्पष्ट user consent के साथ pickup/drop location capture, Android permission denial और GPS-off fallback, backend coordinate validation तथा route-distance source की licensing/cost review। जब तक route source सत्यापित न हो, Owner द्वारा manually entered distance ही स्पष्ट रूप से manual रहे।
- UPI चयन booking request में दर्ज हो सकता है, लेकिन ऐप स्वयं चेतावनी देता है कि UPI payment gateway जुड़ा नहीं है और भुगतान pending रहेगा। इसे UPI QR payment complete या PAID न मानें।
