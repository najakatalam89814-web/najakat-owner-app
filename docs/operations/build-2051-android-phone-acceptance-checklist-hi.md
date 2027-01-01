# NAJAKAT EXPRESS — Build 2051 फोन परीक्षण सूची

दिनांक: 1 जनवरी 2027  
टेस्ट पैकेज: `Najakat-Express-Test-APKs` (GitHub Actions run 53107436619)  
यह सूची वास्तविक Android फोन पर परीक्षण के लिए है। CI में APK बनना वास्तविक फोन पर सफल संचालन का प्रमाण नहीं है।

## परीक्षण से पहले

- केवल भरोसेमंद टेस्ट फोन पर APK लगाएँ; वास्तविक ग्राहक का पैसा या असली पार्सल इस्तेमाल न करें।
- चारों APK अलग-अलग पहचानें: OWNER, CUSTOMER, SELLER, DELIVERY।
- टेस्ट backend पर ही लॉगिन करें। Production credentials या निजी ग्राहक डेटा साझा न करें।
- हर परिणाम को PASS / FAIL / BLOCKED लिखें; FAIL में स्क्रीनशॉट के साथ समय और ऐप भूमिका दर्ज करें। OTP, पासवर्ड, टोकन या UPI संवेदनशील जानकारी स्क्रीनशॉट में न रखें।

## चारों ऐप — साझा परीक्षण

| जाँच | PASS की शर्त |
|---|---|
| Install / launch | ऐप बिना crash खुले |
| Branding | NAJAKAT EXPRESS और सही role दिखे |
| Login | सही credentials से login; गलत password अस्वीकार |
| Role isolation | दूसरे role का menu/API उपलब्ध न हो |
| Share | साझा बटन Android chooser खोले; संदेश में 8095915180 हो |
| Network failure | backend बंद/नेटवर्क बंद होने पर स्पष्ट error; झूठी success नहीं |
| Session | logout के बाद protected screen/API access न हो |

## CUSTOMER

1. नया customer account बनाएँ; दोबारा उसी फोन से registration अस्वीकार हो।
2. Purnia के 14 service areas में सूची और चयन जाँचें।
3. Parcel booking form में pickup GPS अनुमति दें; अनुमति अस्वीकार करने पर manual address विकल्प रहे।
4. GPS केवल booking के दौरान capture हो; ऐप बंद होने पर background tracking न हो।
5. Receiver location capture तभी हो जब receiver मौजूद हो और अनुमति दे।
6. UPI QR scanner में valid UPI QR scan कर payee/VPA/amount की पुष्टि स्क्रीन देखें।
7. QR scan या screenshot से payment अपने-आप PAID न बने।
8. Parcel tracking और payment status देखें; केवल अपना parcel दिखे।

## SELLER

1. Seller registration submit करें; Owner approval से पहले login/operational access न मिले।
2. Owner approval के बाद login और अपना business/pickup विवरण देखें।
3. दूसरे Seller का order/ledger/data न दिखे।
4. Seller wallet screen को earnings/settlement ledger बताए, spendable wallet नहीं।

## DELIVERY

1. Pending approval account login न कर सके; approved account login कर सके।
2. केवल assigned parcel दिखे।
3. Parcel status/hub scan actions में invalid transition अस्वीकार हो।
4. गलत delivery OTP पर delivery complete न हो; पाँच गलत प्रयासों के बाद challenge बंद हो।
5. सही OTP एक बार इस्तेमाल हो; दोबारा वही OTP अस्वीकार हो।
6. Delivery status तभी DELIVERED बने जब OTP सफलतापूर्वक verify हो।

## OWNER

1. Dashboard, approvals, audit log, parcel list और payment register खुलें।
2. Seller/Delivery approval और rejection सही status में दर्ज हों।
3. Parcel assignment केवल eligible delivery partner को हो।
4. CASH payment को Owner तभी confirm करे जब नकद वास्तव में प्राप्त हो; duplicate confirmation अस्वीकार हो।
5. UPI payment को केवल server/provider की सत्यापित पुष्टि के बाद PAID करें; अभी live provider verification उपलब्ध न हो तो PENDING ही रहे।
6. Refund request review को actual refund transfer न समझें; refund केवल वास्तविक transfer और reconciliation के बाद complete हो।
7. Owner ledger में totals और entries match हों; कोई customer दूसरे customer का data न देख सके।

## अभी BLOCKED / live launch से पहले आवश्यक

- फोन नंबर OTP verification और SMS provider end-to-end परीक्षण।
- UPI merchant QR और server-side payment confirmation integration।
- Refund transfer / bank reconciliation।
- वास्तविक सड़क दूरी आधारित fare calculation; straight-line GPS से final fare नहीं।
- Production hosting पर persistent database volume, backups, restore test, HTTPS और secrets।
- Production-signed release APK तथा physical device acceptance testing।
- Customer/Seller/Delivery सहायता और शिकायत escalation की live व्यवस्था।

## Release निर्णय

सभी चार ऐप पर ऊपर के PASS प्रमाण और backend integration checks पूरे होने तक Build 2051 को TEST ONLY रखें। कोई paid provider, production deployment, real-money transaction या public launch इस checklist से स्वतः स्वीकृत नहीं होता।
