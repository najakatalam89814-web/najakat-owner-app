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
- Keep the area selector limited to Kasba, Amour, Jalalgarh, and Purnia.
- Do not hardcode a PIN-prefix rule such as `854xxx`.
- Do not enable strict PIN-to-area approval from this partial list.
- Treat captured area and PIN as operational review data until the complete village/ward-to-post-office mapping and actual delivery coverage have been confirmed.
- Before launch, collect each eligible village/ward, its official post office and PIN, and an Owner-approved operational coverage flag. Verify each row against India Post and local delivery capacity.

## Mapping worksheet (not yet an allowlist)

Use one row per village/ward/post-office combination. Do not fill unknown entries by guessing.

| District | Launch area | Village / ward | Post office | PIN | India Post verified on | Owner coverage approved |
|---|---|---|---|---|---|---|
| Purnia | Kasba | TO VERIFY | TO VERIFY | TO VERIFY | TO VERIFY | NO |
| Purnia | Amour | TO VERIFY | TO VERIFY | TO VERIFY | TO VERIFY | NO |
| Purnia | Jalalgarh | TO VERIFY | TO VERIFY | TO VERIFY | TO VERIFY | NO |
| Purnia | Purnia | TO VERIFY | TO VERIFY | TO VERIFY | TO VERIFY | NO |

Last reviewed: 2026-12-20.
