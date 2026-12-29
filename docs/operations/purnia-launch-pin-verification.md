# NAJAKAT EXPRESS launch-area PIN verification

## Official India Post reference records

India Post's Bihar Circle functional post-office directory lists these named reference offices:

| Launch-area reference | Post office | PIN code |
|---|---|---:|
| Kasba | Kasba S.O | 854330 |
| Amour | Amour B.O | 854315 |
| Jalalgarh | Jalalgarh S.O | 854327 |
| Purnia | Purnea H.O | 854301 |
| Purnia | Purnea City S.O | 854302 |
| Purnia | Purnea Chowk S.O | 854304 |
| Purnia | Khuskibagh S.O | 854305 |
| Purnia | Purnea Polytechnic S.O | 854303 |
| Purnia | Gulabbagh S.O | 854326 |
| Purnia | Ranipatra S.O | 854337 |

Primary official source: India Post, Circle-wise details of Functional Post Offices, Bihar section (PDF, page 17):
https://www.indiapost.gov.in/VAS/DOP_PDFFiles/FunctionalPOs.pdf

The official Purnea Division post-office list also identifies Jalalgarh S.O as 854327:
https://uat.indiapost.gov.in/sites/postalcircles/Bihar/Lists/PostOffices/List%20of%20Post%20offices%20Pin%20code%20Purnea%20Division.pdf

## Why PIN alone cannot identify an operating area

A PIN may cover multiple post offices and settlements. For example, India Post's functional directory lists Baisi S.O with PIN 854315 as well as Amour B.O with the same PIN. Therefore, PIN 854315 alone cannot prove that a pickup or delivery address lies inside the Amour operating boundary.

The Purnia town reference offices above are not a complete list of all villages/wards in the Purnia district or the four launch areas. Do not assume every PIN in Purnea postal division is in launch scope.

## Implementation decision

- Keep six-digit PIN-format validation.
- The booking API recognises all 14 Purnia district block codes: Purnia East, Kasba, Amour, Baisa, Baisi, Banmankhi, Barhara Kothi, Bhawanipur, Dagarua, Dhamdaha, Jalalgarh, Krityanand Nagar, Rupauli, and Srinagar. This is the district-wide block selector scope; it is not proof that every locality is already serviceable.
- Keep six-digit PIN-format validation, but never use PIN format or a PIN prefix such as `854xxx` as proof of coverage.
- A booking is accepted only when both pickup and delivery exactly match one ACTIVE row in `serviceable_localities` (locality + block + post office + PIN). An area/block selection alone cannot make a locality serviceable.
- Treat the official post-office references above as examples only, not a complete village/ward mapping or automatic allowlist.
- To activate full-district coverage safely, collect each eligible village/ward, its official post office and PIN, verify it against India Post, and have the Owner explicitly approve the locality and actual delivery capacity. Until then, unmapped localities must remain unavailable for booking.
- Do not describe the entire district as operationally covered until the active locality register has been populated and physically validated across the district.

## Mapping worksheet (not yet an allowlist)

Use one row per village/ward/post-office combination. Do not fill unknown entries by guessing.

| District | Block | Village / ward | Post office | PIN | India Post verified on | Owner coverage approved |
|---|---|---|---|---|---|---|
| Purnia | Purnia East | TO VERIFY | TO VERIFY | TO VERIFY | TO VERIFY | NO |
| Purnia | Kasba | TO VERIFY | TO VERIFY | TO VERIFY | TO VERIFY | NO |
| Purnia | Amour | TO VERIFY | TO VERIFY | TO VERIFY | TO VERIFY | NO |
| Purnia | Baisa | TO VERIFY | TO VERIFY | TO VERIFY | TO VERIFY | NO |
| Purnia | Baisi | TO VERIFY | TO VERIFY | TO VERIFY | TO VERIFY | NO |
| Purnia | Banmankhi | TO VERIFY | TO VERIFY | TO VERIFY | TO VERIFY | NO |
| Purnia | Barhara Kothi | TO VERIFY | TO VERIFY | TO VERIFY | TO VERIFY | NO |
| Purnia | Bhawanipur | TO VERIFY | TO VERIFY | TO VERIFY | TO VERIFY | NO |
| Purnia | Dagarua | TO VERIFY | TO VERIFY | TO VERIFY | TO VERIFY | NO |
| Purnia | Dhamdaha | TO VERIFY | TO VERIFY | TO VERIFY | TO VERIFY | NO |
| Purnia | Jalalgarh | TO VERIFY | TO VERIFY | TO VERIFY | TO VERIFY | NO |
| Purnia | Krityanand Nagar | TO VERIFY | TO VERIFY | TO VERIFY | TO VERIFY | NO |
| Purnia | Rupauli | TO VERIFY | TO VERIFY | TO VERIFY | TO VERIFY | NO |
| Purnia | Srinagar | TO VERIFY | TO VERIFY | TO VERIFY | TO VERIFY | NO |

Last reviewed: 2026-12-20.
