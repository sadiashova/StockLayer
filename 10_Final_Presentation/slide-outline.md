# Slide outline

12 slides for about 8 minutes, then the demo. The finished slides are in [StockLayer.pptx](StockLayer.pptx); what to say is in the notes.

| # | Title | On the slide | Speaker |
|---|---|---|---|
| 1 | StockLayer: stock and profit you can trust | Course, team names `[TEAM TO FILL IN]`, date | Member 3 |
| 2 | Traders lose money when stock numbers are wrong | Sold twice · expired · cost guessed · nobody knows who changed it | Member 3 |
| 3 | Trade is the largest group of businesses in Bangladesh | 11.7 million economic units; 40.19% wholesale and retail (Economic Census 2024, Financial Express, 8 Apr 2026) | Member 3 |
| 4 | One system, three connected parts | Platform, inventory and sales, purchasing and finance; dashboard with period filter | Member 1 |
| 5 | Every organization sees only its own data | Picture: request → session → tenant data layer → database. "No organization, no query" | Member 1 |
| 6 | Two people decide about risky changes | Roles · no self-approval · audit log also for refused actions | Member 1 |
| 7 | The last unit is sold only once | 10 orders at the same moment → 1 succeeds, 9 get a clear message | Member 2 |
| 8 | We know where the goods are | Available, reserved, in transit, damaged, quarantined, expired | Member 2 |
| 9 | The same sale has two correct costs | 100 at ৳100 + 100 at ৳120, 150 sold: FIFO ৳16,000, average ৳16,500 | Member 3 |
| 10 | The numbers tell us what to buy and whom to pay | Reorder per warehouse · dead stock · what we owe | Member 3 |
| 11 | Tests found real problems before users did | Test numbers and coverage from [final-status.md](final-status.md); 2 critical defects found at the integration, both fixed | Member 2 |
| 12 | What is next | Deployment · feedback from a real shop · barcode · demand forecast. Say clearly what is not built | Member 1 |

Extra slides for questions: data model, permission table, answers to the surprise scenarios
(`05_Project_Management/surprise-challenges.md`), how AI was used (`09_AI_Usage/`).
