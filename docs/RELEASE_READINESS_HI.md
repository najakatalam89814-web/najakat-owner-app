# NAJAKAT EXPRESS — रिलीज़ से पहले की जाँच (हिंदी)

यह सूची वर्तमान कोड और CI की स्थिति के आधार पर है। इसे पूरा होने का प्रमाण तभी मानें जब संबंधित जाँच वास्तव में की गई हो।

## अभी तक सत्यापित

- [x] चार अलग Android application IDs: Owner, Seller, Delivery और Customer।
- [x] चारों Debug APK CI में बनते हैं।
- [x] CI APK signature और application ID जाँचता है।
- [x] Backend automated tests और Docker image build सफल हुए हैं।
- [x] Seller Pickup Address API और स्क्रीन: पता बदलने पर Seller अस्थायी रूप से निष्क्रिय; Owner पुनः मंजूरी के बाद ही लॉगिन।
- [x] Support शिकायत API: Customer/Seller/Delivery अपनी शिकायत दर्ज और देख सकते हैं; Owner सूची, जाँच और समाधान अपडेट कर सकता है; शिकायत बदलाव Audit Log में दर्ज।
- [x] Support API ownership, role restrictions, input validation और audit workflow के automated tests सफल।
- [x] Customer/Seller/Delivery Help & Support और Owner Customer Support स्क्रीन Backend API से जुड़ी।
- [x] Seller और Delivery आवेदन Owner की मंजूरी तक निष्क्रिय रहते हैं।
- [x] Parcel booking में tracking ID का prefix `NRK` है।
- [x] लॉन्च सेवा parcel delivery है; भुगतान विकल्प CASH और UPI हैं।
- [x] बिना Owner tariff के ग्राहक को अनुमानित/गढ़ा हुआ अंतिम किराया नहीं दिखाया जाता।

## लाइव सेवा शुरू करने से पहले अनिवार्य

1. **Production backend URL:** वास्तविक HTTPS API URL तैयार करें। अभी APK में कोई live backend URL प्रमाणित नहीं है।
2. **Render सेवा:** Render में service बनाना और deploy करना अभी प्रमाणित नहीं है। भुगतान वाली service या persistent disk जोड़ने से पहले Render का कुल मासिक मूल्य देखकर Owner की स्पष्ट अनुमति लें।
3. **JWT secret:** Production में कम-से-कम 32 bytes का मजबूत random secret रखें। इसे GitHub/Render के Secret या Environment settings में सीधे डालें; चैट में कभी न भेजें।
4. **पहला Owner account:** केवल सुरक्षित server-side command `npm run owner:create` से बनाएँ। इसके लिए `OWNER_NAME`, `OWNER_PHONE`, `OWNER_PASSWORD` और `JWT_SECRET` server environment में चाहिए। पासवर्ड किसी को न भेजें।
5. **Signing key:** कंपनी के नियंत्रण में Android release keystore बनाकर सुरक्षित offline backup रखें। Keystore और पासवर्ड चैट में साझा न करें। GitHub Actions secrets में Owner स्वयं सेट करें।
6. **Release APK:** असली HTTPS URL और signing secrets सेट होने के बाद ही signed-release workflow चलाएँ। Debug APK को production release न समझें।
7. **फोन परीक्षण:** चारों ऐप अलग-अलग फोन/उपयोगकर्ता भूमिकाओं से खोलकर login, registration, booking, approval, tracking, OTP और payout screens जाँचें।
8. **वास्तविक भुगतान:** UPI gateway/webhook अभी प्रमाणित नहीं है। UPI भुगतान को केवल verified confirmation मिलने पर PAID करें। लाइव भुगतान लेने से पहले gateway और reconciliation परीक्षण करें।
9. **किराया:** Owner द्वारा असली base fee, प्रति किलोमीटर, प्रति किलो, handling, packaging और commission tariff तय/सेट किए बिना live customer price या pickup चालू न करें।
10. **सूचनाएँ:** SMS/WhatsApp integration प्रमाणित नहीं है। अभी automated WhatsApp delivery notice का दावा न करें।
11. **व्यावसायिक तैयारी:** सेवा क्षेत्र, पिनकोड-ब्लॉक मिलान, शिकायत प्रक्रिया, गोपनीयता सूचना और लागू स्थानीय/कानूनी अनुपालन की जाँच करें।

## सुरक्षा नियम

- कोई secret, OTP, keystore या बैंक विवरण चैट में न भेजें।
- बिना अनुमति paid hosting, production deployment, PR merge या live payment चालू न करें।
- ग्राहक का पैसा, Seller payout और Delivery payout केवल सत्यापित ledger/transaction के आधार पर संभालें।
- किसी असफल/अनिश्चित जाँच को सफल न लिखें।

**वर्तमान निष्कर्ष:** Debug APK पैकेज परीक्षण के लिए उपलब्ध है। चारों production-ready, signed, live-connected और device-tested हैं—ऐसा अभी प्रमाणित नहीं है।

## ऐप में अभी अधूरे कार्यप्रवाह

- Owner App: Owner AI Manager अभी केवल परिचय स्क्रीन है; AI संवाद, वॉइस कमांड और कार्रवाई निष्पादन एकीकृत नहीं हैं।
- Seller App: Seller Tutor का टेक्स्ट प्रशिक्षण/वॉइस प्रशिक्षण और Packing & Weight का पूरा backend workflow बाकी है। Pickup Address API और Owner reapproval flow जुड़े हैं।
- Delivery App: Delivery History और My Earnings API से जुड़े हैं; Help & Support शिकायत दर्ज/स्थिति देखने के लिए जुड़ा है। Pickup Verification, Hub Scanning और Delivery Verification के पूर्ण फोन-आधारित कार्यप्रवाह का परीक्षण बाकी है।
- Customer App: Booking History/Tracking और Help & Support शिकायत कार्यप्रवाह जुड़े हैं। Pickup & Delivery अभी परिचयात्मक है; Payment स्क्रीन/UPI QR और वास्तविक भुगतान gateway/webhook उपलब्ध नहीं हैं।

Support शिकायत workflow: Customer/Seller/Delivery अपनी शिकायत दर्ज और देख सकते हैं; Owner सूची, जाँच, समाधान या अस्वीकार कर सकता है। शिकायतों पर दूसरे उपयोगकर्ता के पार्सल की पहुँच रोकी गई है, अंतिम स्थिति के लिए कारण जरूरी है और बंद शिकायत दोबारा नहीं खोली जा सकती। इन कड़े नियमों के automated tests और चारों APK की CI जाँच 18 दिसंबर 2026 को सफल हुई।

इन सुविधाओं को तभी पूर्ण चिह्नित करें जब वास्तविक API, सुरक्षा जाँच, ऐप स्क्रीन, automated tests और आवश्यक फोन परीक्षण साथ में तैयार हों।

## नवीनतम CI प्रमाण (18 दिसंबर 2026)

- नवीनतम सत्यापित workflow run [50344720419](https://github.com/najakatalam89814-web/najakat-owner-app/actions/runs/50344720419) सफल रहा।
- Branch: `fix-seller-delivery-registration`; commit: `cdd801c28195761f309c378b494edf2c13bb5a1a`.
- Backend automated tests: सफल।
- Android build: चारों अलग Debug APK सफल; signature और application ID validation सफल।
- Artifact: `Najakat-Express-APKs`, लगभग 3.61 MB; Artifact ID `17247502759`; समाप्ति 18 मार्च 2027।
- यह CI प्रमाण फोन पर वास्तविक परीक्षण, production signing, live backend deployment या live payment integration का विकल्प नहीं है।


## नवीनतम सत्यापन — Owner OTP पुष्टि सुधार (18 दिसंबर 2026)

- नवीनतम workflow run: [50346408727](https://github.com/najakatalam89814-web/najakat-owner-app/actions/runs/50346408727)
- सत्यापित commit: `7dab6f6a0d7f7bc78b4c2fa8c66eaaa263470c06`.
- Owner App में Delivery OTP जारी करने से पहले पुष्टि संवाद जोड़ा गया है। Owner को Tracking ID और सही ग्राहक की पहचान जाँचने की चेतावनी दी जाती है; OTP केवल पुष्टि के बाद जारी होता है।
- Backend syntax checks, सभी backend tests और production Docker image build सफल।
- चारों अलग Debug APK बने; चारों application IDs और APK signatures सत्यापित; Artifact अपलोड सफल।
- Artifact: `Najakat-Express-APKs`, 3,618,394 bytes; ID `17249785396`; समाप्ति 18 मार्च 2027।
- यह नवीनतम CI परिणाम है; ऊपर दिया गया पुराना CI प्रमाण ऐतिहासिक रिकॉर्ड है।
- अभी भी Production signed release, live HTTPS backend, UPI gateway, SMS/WhatsApp, persistent database backups और वास्तविक फोन परीक्षण बाकी हैं।
