# NAJAKAT EXPRESS — भुगतान सेवा चालू करने की योजना

स्थिति: विकास और टेस्ट की योजना; वास्तविक भुगतान संग्रह या बैंक/UPI प्रदाता सक्रिय नहीं है।

## लॉन्च पर उपलब्ध भुगतान तरीके

- CASH: ग्राहक को बुकिंग/ऑर्डर पर देय राशि और भुगतान स्थिति साफ दिखाई दे। डिलीवरी/कलेक्शन के बाद अधिकृत भूमिका भुगतान दर्ज करे; दोहरी एंट्री रोकने के लिए सर्वर पर idempotency और audit log अनिवार्य हों।
- UPI QR: ग्राहक को ऐप में QR स्कैन/भुगतान निर्देश का सुरक्षित फ्लो मिले। भुगतान की पुष्टि केवल अधिकृत सत्यापन/प्रदाता के सत्यापित callback या बैंक reconciliation से हो। स्क्रीनशॉट, ग्राहक का दावा या स्थानीय ऐप बटन को भुगतान का प्रमाण न माना जाए।
- कार्ड, वॉलेट और नेटबैंकिंग लॉन्च में शामिल नहीं होंगे।

## चारों ऐप में जरूरी व्यवहार

### CUSTOMER
- बुकिंग से पहले कुल रकम, delivery fee, भुगतान तरीका और देय राशि दिखाना।
- CASH या UPI QR चुनना; UPI के लिए QR खोलना/स्कैन करना और pending/paid/failed स्थिति दिखाना।
- भुगतान रसीद, इतिहास और सहायता/विवाद विकल्प।
- विफल/लंबित भुगतान पर दोबारा भुगतान का विकल्प, लेकिन duplicate charge रोकने के साथ।

### SELLER
- अपने ऑर्डर का भुगतान तरीका और भुगतान स्थिति देखना।
- COD/CASH की collection स्थिति और UPI-confirmed स्थिति अलग दिखाना।
- ग्राहक की भुगतान जानकारी या दूसरे दुकानदार के रिकॉर्ड तक पहुँच नहीं।

### DELIVERY
- सौंपे गए parcel/order की payable राशि और collection instruction देखना।
- CASH प्राप्त होने पर राशि दर्ज करने और handover/receipt confirmation का नियंत्रित फ्लो।
- UPI का भुगतान खुद से PAID न कर सके; केवल server-confirmed status देखे।
- दैनिक collection और mismatch रिपोर्ट।

### OWNER
- भुगतान रजिस्टर में CASH/UPI, pending/paid/failed/refunded, तारीख और tracking/order filters।
- cash collection reconciliation, UPI reference, receipt, seller/partner payable, commission और refund audit।
- refund request review; वास्तविक refund transfer तभी जब अलग से सुरक्षित provider प्रक्रिया उपलब्ध और सत्यापित हो।
- सभी financial actions पर actor, समय, रकम, reference और audit trail।

## सुरक्षा और लेखा नियम

- रकम integer paise में; client से आई कुल रकम पर भरोसा नहीं, सर्वर quote दोबारा निकाले।
- UPI QR में किसी व्यक्ति का निजी नंबर या अनधिकृत UPI ID hardcode न हो।
- Payment success केवल backend-verified event/reconciliation से।
- Idempotency key, replay protection, transaction reference uniqueness, role authorization और audit logs।
- Refund approval और refund transfer अलग कार्य; approval अपने-आप पैसे वापस नहीं भेजता।
- दैनिक cash/UPI reconciliation; gross collection, refunds, seller/partner payable, fees, tax और net contribution अलग-अलग रिपोर्ट हों।

## चालू करने के चरण

1. मौजूदा CASH/UPI endpoints और payment ledger के backend tests मजबूत करना।
2. चारों Android role screens को API से जोड़ना और payment state transitions के UI tests जोड़ना।
3. QR scan/display को केवल test-safe flow में जाँचना; payment screenshot को proof न मानना।
4. physical Android devices पर cash collection, failed network, duplicate taps, pending payment और receipt acceptance test करना।
5. किसी वास्तविक UPI/payment provider, merchant account, production credentials या शुल्क को तभी जोड़ना जब Owner provider, शुल्क और खर्च सीमा स्पष्ट रूप से मंजूर करे।
6. production से पहले bank settlement/reconciliation, refund process, privacy/security और legal review पूरा करना।

## अभी सक्रिय नहीं

यह दस्तावेज़ कोई लाइव भुगतान सेवा, बैंक खाता, UPI merchant ID, payment gateway, SMS/OTP, auto-refund या पैसे का लेन-देन चालू नहीं करता। बिना सत्यापित provider और Owner की वित्तीय मंजूरी के वास्तविक UPI collection का दावा नहीं किया जाएगा।
