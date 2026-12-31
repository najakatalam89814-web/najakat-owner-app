# NAJAKAT EXPRESS — चारों ऐप के अलग-अलग पेज और तेज़ सेवा अनुभव

**स्थिति:** लागू करने के लिए UI/UX और acceptance specification। यह दस्तावेज़ अपने-आप यह दावा नहीं करता कि सभी पेज कोड में बन चुके हैं।

## 1. मुख्य नियम

- हर मुख्य सुविधा का अपना अलग स्क्रीन/पेज होगा। एक ही लंबे फॉर्म या एक स्क्रीन में सारी सुविधाएँ नहीं ठूँसी जाएँगी।
- हर पेज का साफ शीर्षक, वापस जाने का रास्ता, संबंधित मुख्य कार्रवाई और loading/empty/error अवस्था होगी।
- एक पेज का काम दूसरे पेज के साथ गड्डमड्ड नहीं होगा। उदाहरण: बुकिंग, भुगतान, ट्रैकिंग, रिफंड अलग पेज।
- बार-बार इस्तेमाल होने वाले काम Home से अधिकतम 1–2 टैप में खुलें।
- केवल वही सेवा/इलाका बुक करने योग्य दिखे जहाँ सत्यापित Seller/Partner और संचालन उपलब्ध हों।
- जल्दी डिलीवरी का वादा तभी दिखे जब pickup दूरी, उपलब्ध Partner, दुकान का तैयारी समय, route और traffic/operational स्थिति के आधार पर अनुमान निकाला जा सके। झूठा “10 मिनट में” वादा नहीं।
- ग्राहक को पुष्टि से पहले अनुमानित pickup, delivery window, शुल्क और शर्तें दिखें। देरी होने पर अपडेट और नया ETA दिखे।
- सूची और पेज pagination/search से तेज़ खुलें; अनावश्यक बार-बार API calls, blocking loading और duplicate booking रोकें।
- मोबाइल नेटवर्क कमजोर हो तो retry और सुरक्षित draft रखें; payment/booking का duplicate submission न हो।

## 2. CUSTOMER APP — अलग-अलग पेज

1. **Home:** Parcel भेजें, Parcel पाएँ, Shopping, Food (अगले चरण में), Ride/Transport (कानूनी व संचालन मंजूरी के बाद), Search, Saved Addresses, Help.
2. **Service Area:** जिला/प्रखंड/इलाका चुनना और उपलब्धता देखना।
3. **Quick Send Parcel:** छोटा, चरणबद्ध form; pickup address, receiver, parcel details, weight/dimensions, preferred pickup.
4. **Receive Parcel:** आने वाले पार्सल, receiver confirmation, delivery preference और tracking.
5. **Address Book:** घर/दुकान/अन्य पते जोड़ना, बदलना, default चुनना।
6. **Parcel Quote:** दूरी/वजन/आकार/सेवा के हिसाब से किराया, ETA और शर्तें।
7. **Booking Review:** सभी विवरण जाँचकर अंतिम पुष्टि।
8. **Booking Success:** NRK Tracking ID और अगला कदम।
9. **Live Tracking:** वर्तमान स्थिति, समयरेखा, उपलब्ध होने पर map/ETA और संपर्क का सुरक्षित तरीका।
10. **My Sent Parcels:** भेजे गए पार्सल की सूची और filters.
11. **Incoming Parcels:** आने वाले पार्सल की अलग सूची।
12. **Parcel Details:** sender/receiver विवरण का सीमित प्रदर्शन, status और proof.
13. **Payment:** CASH या सत्यापित UPI QR flow; भुगतान का status.
14. **Scan UPI QR:** QR पढ़ना, payee/amount की पुष्टि; scan अपने-आप payment नहीं करता।
15. **Receipts & Payment History:** रसीद, transaction status और तारीख।
16. **Cancel Booking:** लागू नियम, कारण और cancellation result.
17. **Refund Requests:** request, reason, status और निर्णय।
18. **Notifications:** booking, pickup, delay, delivery और payment updates.
19. **Help & Support:** विषय चुनना, case बनाना, case status.
20. **Profile & Security:** account details, password/session controls.
21. **How-to Help:** हिंदी/उर्दू निर्देश और छोटे प्रशिक्षण वीडियो।

## 3. SELLER APP — अलग-अलग पेज

1. **Seller Home:** आज के orders, pending pickups, urgent preparation और alerts.
2. **Registration Status:** application, missing information और Owner approval status.
3. **Business Profile:** दुकान/व्यवसाय विवरण।
4. **Pickup Addresses:** अलग-अलग pickup locations और उनकी approval स्थिति।
5. **Add Pickup Address:** पता, locality और contact।
6. **Catalog:** सामान की सूची।
7. **Add/Edit Product:** नाम, फोटो, category, विवरण और price.
8. **Stock Management:** उपलब्ध मात्रा, out-of-stock और low-stock alerts.
9. **Incoming Orders:** नए orders अलग queue में।
10. **Order Details:** items, address, customer instructions और promised time.
11. **Accept/Reject Order:** कारण और तैयारी समय।
12. **Prepare & Ready:** preparation progress और ready-for-pickup action.
13. **Pickup Handover:** parcel count, package check, QR/OTP proof.
14. **Parcel Bookings:** Seller द्वारा भेजे गए parcels.
15. **Packing & Weight:** package dimensions, declared weight और hub re-check note.
16. **Tracking:** Seller के parcels की tracking.
17. **Payments:** payment-wise records.
18. **Commission & Settlement:** gross, commission, deductions, payable और settlement status अलग-अलग।
19. **Returns/Complaints:** issue details और response.
20. **Reports:** daily/weekly orders, cancellations और sales summaries.
21. **Help & Training:** हिंदी/उर्दू guides and videos.
22. **Seller Profile & Security:** account and authorized staff settings (यदि लागू हों)।

## 4. DELIVERY PARTNER APP — अलग-अलग पेज

1. **Partner Home:** online/offline, service area, available tasks और safety alert.
2. **Availability:** काम लेने की स्थिति और working area.
3. **New Offers:** nearby eligible jobs; distance, estimated time, payout and parcel size shown before accept.
4. **Offer Details:** pickup/drop summary and terms.
5. **My Active Tasks:** accepted jobs only.
6. **Navigate to Pickup:** pickup route, address and safe contact.
7. **Pickup Verification:** parcel/label check, QR/OTP and issue reporting.
8. **Hub Drop & Scan:** hub arrival, scan, handover and timestamp.
9. **Sort/Next Route:** assigned next-leg information (authorized hub role only).
10. **Navigate to Delivery:** receiver address and route.
11. **Delivery Verification:** receiver OTP or approved proof process.
12. **Cash Collection:** due amount and collection confirmation, if assigned.
13. **UPI Payment Status:** verified status only; screenshot is not proof.
14. **Completed Tasks:** delivery history.
15. **Earnings:** base pay, distance/weight adjustments, incentives, deductions and payable ledger.
16. **Bonus Progress:** eligible completed jobs, thresholds and qualification window; no guaranteed income claim.
17. **Referral:** referral status and eligibility; reward only after server-confirmed qualification.
18. **Payout History:** settlement status and references.
19. **Support & Safety:** breakdown, accident, parcel issue, customer unavailable and emergency escalation.
20. **Documents & Verification:** own application/document status; sensitive documents protected.
21. **Training:** pickup, hub scan, delivery proof and safety videos.
22. **Profile & Security:** account, vehicle and service-area details.

## 5. OWNER APP — अलग-अलग पेज

1. **Owner Dashboard:** daily operations and exception alerts.
2. **Live Operations:** active bookings, delayed jobs and unassigned parcels.
3. **Booking Management:** search/filter and parcel detail.
4. **Incoming/Outgoing Flow:** incoming parcels and outgoing dispatch queues separately.
5. **Assignment Desk:** match jobs to approved available partners by area, distance, capacity and workload.
6. **Partner Directory:** approved/pending/suspended lists.
7. **Partner Application Review:** approve/reject/request information with audit reason.
8. **Seller Directory:** seller status and service area.
9. **Seller Approval:** review and decision with audit.
10. **Pickup Address Review:** address approval and locality evidence.
11. **Hub Dashboard:** arrivals, scans, sorting, dispatch and exceptions.
12. **Hub Scan:** scan one parcel and record custody transition.
13. **Service Areas:** district/block/locality/PIN verification and activation.
14. **Pricing Rules:** base, distance, weight, dimensions, handling and service fees; version and effective date.
15. **ETA & Capacity Monitor:** workload and delay trends; estimates are not guarantees.
16. **Payment Register:** cash/UPI statuses and reconciliation.
17. **Refund Review:** reason, evidence, decision and separate actual transfer record.
18. **Seller Settlements:** payable ledger and settlement reference.
19. **Partner Earnings & Payouts:** ledger, incentive and payout records.
20. **Referral & Bonus Rules:** draft rules, fraud controls and approval before payable activation.
21. **Customer Support Cases:** complaint queues and escalation.
22. **Reports:** operations, revenue, cost, cancellation and delay.
23. **Audit Log:** actor, action, time, target and outcome.
24. **AI Manager:** owner-only suggestions and routine assistance; high-impact action confirmation.
25. **Compliance & Documents:** policies, verification status and expiry reminders.
26. **System Health:** API/database/queue health and backup status.
27. **Owner Settings & Security:** role access, session and security settings.
28. **Training & Help:** Owner procedures.

## 6. तेज़ सामान पहुँचाने और आने वाले सामान का संचालन

- Booking submit होते ही server idempotency key से duplicate booking रोकता है और booking ID लौटाता है।
- Assignment केवल approved, online, serviceable और capacity-eligible Partner को।
- Dispatch priority: promised window, parcel age, pickup readiness, distance, route feasibility, partner workload and special handling; Owner override audited.
- Seller preparation time और Partner travel time अलग-अलग calculate हों।
- Pickup scan → hub receive (यदि hub route है) → sort → dispatch → delivery OTP/proof; हर custody transition timestamped.
- Direct delivery जहाँ सुरक्षित और operationally feasible हो, वहाँ अनावश्यक hub detour न हो।
- Incoming parcels के लिए receiver notification, expected window, failed-attempt reason and re-delivery scheduling.
- Delay/exception queue Owner को दिखे; customer को truthful updated ETA.
- Batch assignment/route grouping तभी जब इससे वास्तविक समय/खर्च घटे और parcel SLA न टूटे।
- Partner को हर offer में अनुमानित दूरी, समय, parcel size, payout और destination दिखे ताकि वह informed decision ले।
- Safety, package integrity, prohibited-goods and payment verification cannot be skipped for speed.

## 7. Common page quality checklist

हर पेज में:
- अलग route/screen identity और clear title.
- Loading, empty, error, offline and retry states.
- Role-based access enforced by backend, not just hidden buttons.
- Input validation and accessible Hindi labels.
- Search/filter/pagination for long lists.
- Confirmation for destructive actions; audit trail for Owner decisions.
- No secrets, full identity documents or unnecessary personal data in logs.
- Network timeout, retry safety and duplicate-submit protection.
- Analytics for page load, API latency and failed task transitions without exposing personal data.

## 8. Completion definition

किसी पेज को complete तभी मानें जब UI, backend endpoint, role permissions, validation, error states, audit/ledger where relevant, automated tests and Android device testing pass हों। केवल menu item या placeholder screen होना feature completion नहीं है।

**Rollout:** पहले parcel customer/seller/partner/owner journeys और incoming/outgoing tracking को end-to-end पूरा करें। Shopping, food, passenger rides और goods transport के pages अलग-अलग रखे जाएँ और संबंधित legal/operational gates पास होने तक booking बंद रहे।
