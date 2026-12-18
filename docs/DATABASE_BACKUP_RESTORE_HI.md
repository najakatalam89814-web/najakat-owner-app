# NAJAKAT EXPRESS — SQLite बैकअप और रीस्टोर (हिंदी)

## यह सुविधा क्या करती है

- `npm run db:backup` SQLite का online backup बनाता है। यह चालू डेटाबेस को SQLite backup API से कॉपी करता है; केवल मुख्य `.sqlite` फ़ाइल की साधारण कॉपी नहीं करता।
- डिफ़ॉल्ट बैकअप स्थान: डेटाबेस के पास `backups/` फ़ोल्डर। Render blueprint में इसका पूरा स्थान `/app/backend/data/backups/` होगा।
- बैकअप बनने के बाद स्क्रिप्ट SQLite `integrity_check` और `foreign_key_check` चलाती है।
- बैकअप फ़ोल्डर की अनुमति हर बार `700` (केवल मालिक को पूरा अधिकार) की जाती है।
- बैकअप फ़ाइल की अनुमति `600` (केवल मालिक पढ़/लिख सकता है) की जाती है।
- बैकअप बनाते या जाँचते समय त्रुटि आए तो अधूरी बैकअप फ़ाइल हटाने की कोशिश होती है।

## बैकअप चलाना

Backend फ़ोल्डर में:

```bash
npm run db:backup
```

सफल होने पर कमांड JSON में `success: true`, फ़ाइल का रास्ता, आकार और integrity परिणाम दिखाती है।

वैकल्पिक रूप से `DATABASE_BACKUP_DIR` से बैकअप फ़ोल्डर तय किया जा सकता है। Relative path Backend फ़ोल्डर के अनुसार होगा; absolute path भी स्वीकार है।

## बहुत जरूरी — अभी क्या स्वचालित नहीं है

1. यह कमांड अपने-आप रोज़ नहीं चलती। कोई scheduled backup job अभी configure नहीं है।
2. Render की उसी persistent disk में रखा backup, disk failure या account/service deletion से सुरक्षा नहीं देता।
3. उत्पादन शुरू करने से पहले verified backup को Render से अलग सुरक्षित स्थान पर कॉपी करने और नियमित restore test की व्यवस्था जरूरी है।
4. इस सुविधा से कोई cloud storage account, अतिरिक्त paid service या स्वचालित upload चालू नहीं होता।

इसलिए केवल इस local backup को पूर्ण disaster-recovery योजना न मानें। सार्वजनिक ग्राहक बुकिंग शुरू करने से पहले off-site backup और restore प्रक्रिया लागू व परीक्षणित होनी चाहिए।

## रीस्टोर के समय सावधानी

- रीस्टोर से पहले API सेवा रोकें ताकि कोई नया parcel/payment लिखे जाने का जोखिम न रहे।
- वर्तमान database और उसके साथ मौजूद `-wal` / `-shm` फ़ाइलों की सुरक्षित अलग प्रति रखें।
- केवल integrity जाँची हुई backup फ़ाइल इस्तेमाल करें।
- रीस्टोर के बाद API health, login, parcel history और payout ledger की जाँच करें।
- यह प्रक्रिया production पर चलाने से पहले test environment में आज़माएँ। बिना Owner की स्पष्ट अनुमति live database को replace न करें।

## सुरक्षा

Database और backup में ग्राहक के नाम, फ़ोन, पते, भुगतान तथा parcel संबंधी निजी जानकारी हो सकती है। इन्हें सार्वजनिक GitHub repository, chat, या खुले link पर upload न करें। Backup फ़ाइल किसी को भेजने से पहले Owner की अनुमति और सुरक्षित transfer व्यवस्था जरूरी है।
