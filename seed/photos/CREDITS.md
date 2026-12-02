# Photo credits

The product photos in this folder are used by the seed script (`npm run seed`), which uploads
them to the `product-photos` bucket and links them to the seeded products listed in
`seed/klows-seed.json` (each product's `"photo"` field). Products without a photo keep the
emoji tile. The photos show the dish, not food from the demo stores (the stores are made up).

All of them come from [Wikimedia Commons](https://commons.wikimedia.org/) under public
domain, CC0, CC BY or CC BY-SA licences (no "non-commercial" or "no derivatives" licences).
The same list is shown in the app at `/credits` ("Photo credits").

**Changes made:** every photo was resized to 640 px wide and saved again as JPEG (metadata
removed); the app also crops it to a square on screen. Resized CC BY-SA photos are adapted
works and stay under their CC BY-SA licence (the same version as the original). CC BY photos
stay under their CC BY licence. CC0 and public domain photos need no credit; they are listed
anyway.

**Swapping in your own photo:** replace the file (same name, or a new name in the product's
`"photo"` field), change its entry in `credits.json` to `"license": "Own photo"` and
`"author": "Klows project team"` (no `license_url`, no `source`), update its row below,
then run `npm run seed`. The seed refuses a photo that has no entry in `credits.json` or no row
here.

| File | Used for | Original | Author | Licence |
| --- | --- | --- | --- | --- |
| `adobo.jpg` | Chicken Adobo with Rice, Family Adobo Tray | [Chicken adobo.jpg](https://commons.wikimedia.org/wiki/File:Chicken_adobo.jpg) | dbgg1979 on flickr | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) |
| `arroz-caldo.jpg` | Arroz Caldo | [Arroz caldo from Street Sarap at the Terminal 3 of the Ninoy Aquino International Airport (2026-01-14).jpg](https://commons.wikimedia.org/wiki/File:Arroz_caldo_from_Street_Sarap_at_the_Terminal_3_of_the_Ninoy_Aquino_International_Airport_(2026-01-14).jpg) | Wide Awake! | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `balut.jpg` | Balut | [The Balut.jpg](https://commons.wikimedia.org/wiki/File:The_Balut.jpg) | JBYBIOSA | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `banana-bread.jpg` | Banana Walnut Loaf | [Walnut-Bourbon Banana Bread loaf and slices on a plate.jpg](https://commons.wikimedia.org/wiki/File:Walnut-Bourbon_Banana_Bread_loaf_and_slices_on_a_plate.jpg) | Whitney | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) |
| `banana-cue.jpg` | Banana Cue (2 sticks) | [Banana cue 3.jpg](https://commons.wikimedia.org/wiki/File:Banana_cue_3.jpg) | Obsidian Soul | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) |
| `bangsilog.jpg` | Bangsilog | [Bangsilog.jpg](https://commons.wikimedia.org/wiki/File:Bangsilog.jpg) | Maffeth.opiana | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `beef-mami.jpg` | Beef Mami | [Beef mami soup.jpg](https://commons.wikimedia.org/wiki/File:Beef_mami_soup.jpg) | SJasminum | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `betamax.jpg` | Betamax (5 sticks), Betamax (3 sticks) | [2432Foods Fruits Vegetables Cuisine Bulacan 08.jpg](https://commons.wikimedia.org/wiki/File:2432Foods_Fruits_Vegetables_Cuisine_Bulacan_08.jpg) | Judgefloro | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `bibingka.jpg` | Bibingka | [Bibingka (Philippines) 2.jpg](https://commons.wikimedia.org/wiki/File:Bibingka_(Philippines)_2.jpg) | Obsidian Soul | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `bicol-express.jpg` | Bicol Express with Rice | [Bicol Express, Feb 2024.jpg](https://commons.wikimedia.org/wiki/File:Bicol_Express,_Feb_2024.jpg) | Ralff Nestor Nacor | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `biko.jpg` | Biko (box) | [Biko Latik.jpg](https://commons.wikimedia.org/wiki/File:Biko_Latik.jpg) | Glenda226 | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `binatog.jpg` | Binatog (cup) | [7978Poblacion, Baliuag, Bulacan 19.jpg](https://commons.wikimedia.org/wiki/File:7978Poblacion,_Baliuag,_Bulacan_19.jpg) | Judgefloro | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `brownies.jpg` | Fudgy Brownies (box of 6) | [Chocolate brownies without table.jpg](https://commons.wikimedia.org/wiki/File:Chocolate_brownies_without_table.jpg) | Gdr (modified by Lyzzy) | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) |
| `buko-juice.jpg` | Buko Juice (16 oz) | [Buko juice (coconut water in the Philippines).jpg](https://commons.wikimedia.org/wiki/File:Buko_juice_(coconut_water_in_the_Philippines).jpg) | John Ong | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) |
| `buko-pandan.jpg` | Buko Pandan (tub) | [Buko Pandan Salad In a bowl together with gelatin and buko strips.jpg](https://commons.wikimedia.org/wiki/File:Buko_Pandan_Salad_In_a_bowl_together_with_gelatin_and_buko_strips.jpg) | Joost Nusselder | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) |
| `bulalo.jpg` | Bulalo Solo with Rice, Bulalo Family Pot | [Bulalo (Philippines).jpg](https://commons.wikimedia.org/wiki/File:Bulalo_(Philippines).jpg) | Obsidian Soul | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `burger.jpg` | Classic Burger | [Cheeseburger.jpg](https://commons.wikimedia.org/wiki/File:Cheeseburger.jpg) | Renee Comet (photographer) | Public domain |
| `calamansi-juice.jpg` | Calamansi Juice | [Calamansi juice (Filipino lemonade).jpg](https://commons.wikimedia.org/wiki/File:Calamansi_juice_(Filipino_lemonade).jpg) | Obsidian Soul | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `cassava-cake.jpg` | Cassava Cake (tub) | [Cassava cake (Philippines) - Bibingkang kamoteng kahoy 01.jpg](https://commons.wikimedia.org/wiki/File:Cassava_cake_(Philippines)_-_Bibingkang_kamoteng_kahoy_01.jpg) | Obsidian Soul | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `champorado.jpg` | Champorado | [Champorado.jpg](https://commons.wikimedia.org/wiki/File:Champorado.jpg) | Josh James from Imus, Philippines | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) |
| `chicharon-bulaklak.jpg` | Chicharon Bulaklak | [Chicharon bulaklak.jpg](https://commons.wikimedia.org/wiki/File:Chicharon_bulaklak.jpg) | RaywollesenFortes | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `chicken-mami.jpg` | Chicken Mami | [Mamijf.JPG](https://commons.wikimedia.org/wiki/File:Mamijf.JPG) | Ramon FVelasquez | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) |
| `chocolate-cake.jpg` | Chocolate Moist Cake (8 inch) | [Chocolate Cake Slice in bin (32180558890).jpg](https://commons.wikimedia.org/wiki/File:Chocolate_Cake_Slice_in_bin_(32180558890).jpg) | Willis Lam | [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/) |
| `cinnamon-rolls.jpg` | Cinnamon Rolls (4 pcs) | [Homemade Cinnamon rolls 01.jpg](https://commons.wikimedia.org/wiki/File:Homemade_Cinnamon_rolls_01.jpg) | Pannet | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `egg-pie.jpg` | Egg Pie (whole) | [Egg pie whole1.jpg](https://commons.wikimedia.org/wiki/File:Egg_pie_whole1.jpg) | Valenzuela400 | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `empanada.jpg` | Chicken Empanada | [Empanada (Philippines).jpg](https://commons.wikimedia.org/wiki/File:Empanada_(Philippines).jpg) | Obsidian Soul | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `ensaymada.jpg` | Classic Ensaymada (box of 4), Ensaymada | [Filipino ensaymada (ensaimada).jpg](https://commons.wikimedia.org/wiki/File:Filipino_ensaymada_(ensaimada).jpg) | Obsidian Soul | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `fishball.jpg` | Fishball (10 pcs) | [202403 A street food vendor in Manila 2 - his fishballs.jpg](https://commons.wikimedia.org/wiki/File:202403_A_street_food_vendor_in_Manila_2_-_his_fishballs.jpg) | Jonashtand | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `fries.jpg` | Fries | [Truffle oil french fries (33024792848).jpg](https://commons.wikimedia.org/wiki/File:Truffle_oil_french_fries_(33024792848).jpg) | Tony Webster from Minneapolis, Minnesota, United States | [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/) |
| `garlic-rice.jpg` | Extra Garlic Rice | [Garlic Fried Rice (4552331796).jpg](https://commons.wikimedia.org/wiki/File:Garlic_Fried_Rice_(4552331796).jpg) | Arnold Gatilao from Oakland, CA, USA | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) |
| `ginataang-kalabasa.jpg` | Ginataang Kalabasa at Sitaw | [Ginataang kalabasa (Philippines).jpg](https://commons.wikimedia.org/wiki/File:Ginataang_kalabasa_(Philippines).jpg) | Obsidian Soul | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `ginataang-mais.jpg` | Ginataang Mais (cup) | [Ginataang mais (Cebu).jpg](https://commons.wikimedia.org/wiki/File:Ginataang_mais_(Cebu).jpg) | whologwhy | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) |
| `goto.jpg` | Goto, Goto Special | [Goto (lugaw).jpg](https://commons.wikimedia.org/wiki/File:Goto_(lugaw).jpg) | MarvinBikolano | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `halo-halo.jpg` | Halo-Halo | [Halo halo1.jpg](https://commons.wikimedia.org/wiki/File:Halo_halo1.jpg) | bingbing from Quezon City, Philippines | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) |
| `hotdog-sandwich.jpg` | Hotdog Sandwich | [Mmm... hot dog with cheese sauce (6190694912).jpg](https://commons.wikimedia.org/wiki/File:Mmm..._hot_dog_with_cheese_sauce_(6190694912).jpg) | jeffreyw | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) |
| `iced-tea.jpg` | Iced Tea, Iced Tea (16 oz) | [Iced tea with ice cubes.jpg](https://commons.wikimedia.org/wiki/File:Iced_tea_with_ice_cubes.jpg) | Editor at Large | [CC BY-SA 2.5](https://creativecommons.org/licenses/by-sa/2.5/) |
| `isaw.jpg` | Isaw ng Manok (5 sticks), Chicken Isaw (5 sticks) | [Isaw in Apalit 14.jpg](https://commons.wikimedia.org/wiki/File:Isaw_in_Apalit_14.jpg) | RamaGaspar | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `kamote-cue.jpg` | Kamote Cue (2 sticks) | [3395San Antonio Valley Street Foods 06.jpg](https://commons.wikimedia.org/wiki/File:3395San_Antonio_Valley_Street_Foods_06.jpg) | Judgefloro | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `kapeng-barako.jpg` | Hot Coffee, Kapeng Barako | [Moon Garden (Tagaytay) Kapeng Barako.jpg](https://commons.wikimedia.org/wiki/File:Moon_Garden_(Tagaytay)_Kapeng_Barako.jpg) | Yvette Tan | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) |
| `kare-kare.jpg` | Kare-Kare with Rice | [Oxtail kare-kare 1.JPG](https://commons.wikimedia.org/wiki/File:Oxtail_kare-kare_1.JPG) | BrokenSphere | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) |
| `kutsinta.jpg` | Kutsinta (12 pcs), Kutsinta (10 pcs) | [Putocuchintajf.JPG](https://commons.wikimedia.org/wiki/File:Putocuchintajf.JPG) | Ramon FVelasquez | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) |
| `kwek-kwek.jpg` | Kwek-Kwek (4 pcs), Kwek-Kwek (5 pcs) | [Kwek-kwek, Dec 2025.jpg](https://commons.wikimedia.org/wiki/File:Kwek-kwek,_Dec_2025.jpg) | Ralff Nestor Nacor | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `leche-flan.jpg` | Leche Flan (llanera) | [Homemade Flan.jpg](https://commons.wikimedia.org/wiki/File:Homemade_Flan.jpg) | Cary Bass | [CC BY-SA 2.5](https://creativecommons.org/licenses/by-sa/2.5/) |
| `lechon-kawali.jpg` | Lechon Kawali with Rice | [Lechon Kawali - BRUHA 2024-05-23.jpg](https://commons.wikimedia.org/wiki/File:Lechon_Kawali_-_BRUHA_2024-05-23.jpg) | Andy Li | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `lechon-manok-rice.jpg` | Lechon Manok Rice Meal | [Lechon Manok + Rice (Taichung), Nov 2024.jpg](https://commons.wikimedia.org/wiki/File:Lechon_Manok_%2B_Rice_(Taichung),_Nov_2024.jpg) | Ralff Nestor Nacor | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `lechon-manok.jpg` | Lechon Manok (whole) | [Lechon Manok (Taichung), Nov 2024.jpg](https://commons.wikimedia.org/wiki/File:Lechon_Manok_(Taichung),_Nov_2024.jpg) | Ralff Nestor Nacor | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `lomi.jpg` | Special Lomi, Lomi Family Size | [09990jfCuisine of Bulacan Lomifvf 02.jpg](https://commons.wikimedia.org/wiki/File:09990jfCuisine_of_Bulacan_Lomifvf_02.jpg) | Judgefloro | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `longsilog.jpg` | Longsilog | [Skinless Longsilog in Taichung.jpg](https://commons.wikimedia.org/wiki/File:Skinless_Longsilog_in_Taichung.jpg) | Ralff Nestor Nacor | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `lugaw-egg.jpg` | Lugaw with Egg | [Lugaw egg.jpg](https://commons.wikimedia.org/wiki/File:Lugaw_egg.jpg) | FBenjr123 | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `lugaw.jpg` | Plain Lugaw | [Lugaw with calamansi26.jpg](https://commons.wikimedia.org/wiki/File:Lugaw_with_calamansi26.jpg) | SJasminum | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `lumpiang-shanghai.jpg` | Lumpiang Shanghai (30 pcs) | [Lumpiang Shanghai (Philippines).jpg](https://commons.wikimedia.org/wiki/File:Lumpiang_Shanghai_(Philippines).jpg) | Arnold Gatilao | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) |
| `lumpiang-togue.jpg` | Lumpiang Togue (3 pcs), Fried Lumpia (5 pcs) | [Lumpiang Toge.jpg](https://commons.wikimedia.org/wiki/File:Lumpiang_Toge.jpg) | Elmer B. Domingo | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `lychee-tea.jpg` | Lychee Fruit Tea | [Lychee sorbet black tea with mint leaf.jpg](https://commons.wikimedia.org/wiki/File:Lychee_sorbet_black_tea_with_mint_leaf.jpg) | Janine from Mililani, Hawaii, United States | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) |
| `mais-con-yelo.jpg` | Mais con Yelo (12 oz) | [Mais con yelo.jpg](https://commons.wikimedia.org/wiki/File:Mais_con_yelo.jpg) | Kabu Sawsaw | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `maja-blanca.jpg` | Maja Blanca (tray) | [Maja Blanca (Coconut Pudding).jpg](https://commons.wikimedia.org/wiki/File:Maja_Blanca_(Coconut_Pudding).jpg) | Ralff Nestor Nacor | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `menudo.jpg` | Pork Menudo with Rice | [Pork Menudo, Jun 2024.jpg](https://commons.wikimedia.org/wiki/File:Pork_Menudo,_Jun_2024.jpg) | Ralffralff | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `milk-tea.jpg` | Wintermelon Milk Tea, Okinawa Milk Tea | [Classic bubble tea.jpg](https://commons.wikimedia.org/wiki/File:Classic_bubble_tea.jpg) | Oqmilteashop | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) |
| `monay.jpg` | Monay (4 pcs) | [Pan de monja (Monay) Philippines.jpg](https://commons.wikimedia.org/wiki/File:Pan_de_monja_(Monay)_Philippines.jpg) | Obsidian Soul | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `nilagang-mais.jpg` | Nilagang Mais (1 pc) | [Boiled corn on a white plate.jpg](https://commons.wikimedia.org/wiki/File:Boiled_corn_on_a_white_plate.jpg) | TudorTulok | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `palabok.jpg` | Pancit Palabok Bilao, Palabok Solo, Palabok (solo) | [Pancit palabok with calamansi (cropped).jpg](https://commons.wikimedia.org/wiki/File:Pancit_palabok_with_calamansi_(cropped).jpg) | Judgefloro | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `pan-de-coco.jpg` | Pan de Coco (6 pcs) | [Pan de coco.jpg](https://commons.wikimedia.org/wiki/File:Pan_de_coco.jpg) | Bagoto | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `pancit-canton.jpg` | Pancit Canton Bilao, Pancit Canton Bilao (good for 8–10) | [Plate of Pancit Canton.jpg](https://commons.wikimedia.org/wiki/File:Plate_of_Pancit_Canton.jpg) | Joost Nusselder | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) |
| `pancit-malabon.jpg` | Pancit Malabon (solo), Pancit Malabon Bilao (good for 8–10) | [Pancit Malabon in Bilao, Jun 2024.jpg](https://commons.wikimedia.org/wiki/File:Pancit_Malabon_in_Bilao,_Jun_2024.jpg) | Ralff Nestor Nacor | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `pandesal.jpg` | Pandesal (10 pcs) | [Pan de sal (Philippines) 02.jpg](https://commons.wikimedia.org/wiki/File:Pan_de_sal_(Philippines)_02.jpg) | Obsidian Soul | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `pares.jpg` | Beef Pares with Garlic Rice | [Beef Pares with Fried Rice.jpg](https://commons.wikimedia.org/wiki/File:Beef_Pares_with_Fried_Rice.jpg) | Ralff Nestor Nacor | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `pastillas.jpg` | Pastillas de Leche (10 pcs) | [Wrapped pastillas de leche.JPG](https://commons.wikimedia.org/wiki/File:Wrapped_pastillas_de_leche.JPG) | BrokenSphere | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) |
| `pinakbet.jpg` | Pinakbet with Rice | [Pinakbet (Ilocano-style), Mar 2024.jpg](https://commons.wikimedia.org/wiki/File:Pinakbet_(Ilocano-style),_Mar_2024.jpg) | Ralff Nestor Nacor | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `pork-barbecue.jpg` | Pork Barbecue (10 sticks), Pork Barbecue (3 sticks), Pork BBQ (2 sticks) | [Inihaw na baboy (Filipino pork barbecue on skewers).jpg](https://commons.wikimedia.org/wiki/File:Inihaw_na_baboy_(Filipino_pork_barbecue_on_skewers).jpg) | Obsidian Soul | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `puto-bumbong.jpg` | Puto Bumbong (3 pcs) | [Puto Bumbong outside Our Lady of the Abandoned Sta Ana-2.jpg](https://commons.wikimedia.org/wiki/File:Puto_Bumbong_outside_Our_Lady_of_the_Abandoned_Sta_Ana-2.jpg) | Churihan | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `sago-gulaman.jpg` | Sago't Gulaman (16 oz), Sago't Gulaman | [Sago't Gulaman.jpg](https://commons.wikimedia.org/wiki/File:Sago%27t_Gulaman.jpg) | Televido | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `salabat.jpg` | Salabat | [Ginger Tea .jpg](https://commons.wikimedia.org/wiki/File:Ginger_Tea_.jpg) | Trupti.gauns | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `sapin-sapin.jpg` | Sapin-Sapin (box) | [Sapin-sapin (Philippines) 04.jpg](https://commons.wikimedia.org/wiki/File:Sapin-sapin_(Philippines)_04.jpg) | Obsidian Soul | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `shawarma-rice.jpg` | Beef Shawarma Rice, Chicken Shawarma Rice | [Shawarma Rice from the Philippines.jpg](https://commons.wikimedia.org/wiki/File:Shawarma_Rice_from_the_Philippines.jpg) | Ralff Nestor Nacor | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `sinigang.jpg` | Pork Sinigang with Rice | [Sinigang na Baboy with Taro.jpg](https://commons.wikimedia.org/wiki/File:Sinigang_na_Baboy_with_Taro.jpg) | MarvinBikolano | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `siomai.jpg` | Pork Siomai (4 pcs), Siomai (4 pcs) | [Siomai sa Tisa.jpg](https://commons.wikimedia.org/wiki/File:Siomai_sa_Tisa.jpg) | Herbertkikoy | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `sisig.jpg` | Pork Sisig with Rice, Sisig Platter (good for 3), Sizzling Sisig | [Sizzling Sisig.jpg](https://commons.wikimedia.org/wiki/File:Sizzling_Sisig.jpg) | Ej Afable | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `spaghetti.jpg` | Filipino-Style Spaghetti Tray | [Spaghetti Filipino Recipe.jpg](https://commons.wikimedia.org/wiki/File:Spaghetti_Filipino_Recipe.jpg) | pulaw | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) |
| `spanish-bread.jpg` | Spanish Bread (6 pcs), Spanish Bread (5 pcs) | [Spanish bread (Señorita bread) - Philippines 05.jpg](https://commons.wikimedia.org/wiki/File:Spanish_bread_(Se%C3%B1orita_bread)_-_Philippines_05.jpg) | Obsidian Soul | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `taho.jpg` | Classic Taho (12 oz) | [Taho2.jpg](https://commons.wikimedia.org/wiki/File:Taho2.jpg) | w:en:User:Kguirnela | [CC BY 2.5](https://creativecommons.org/licenses/by/2.5/) |
| `tapa.jpg` | Tapa with Rice | [Beef tapa with steamed rice and sliced tomato and cucumber.jpg](https://commons.wikimedia.org/wiki/File:Beef_tapa_with_steamed_rice_and_sliced_tomato_and_cucumber.jpg) | Efrenefren | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `tapsilog.jpg` | Tapsilog | [Beef Tapa with Egg.jpg](https://commons.wikimedia.org/wiki/File:Beef_Tapa_with_Egg.jpg) | Maffeth.opiana | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `tocilog.jpg` | Tocilog | [Tocilog.jpg](https://commons.wikimedia.org/wiki/File:Tocilog.jpg) | Maffeth.opiana | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `tokwat-baboy.jpg` | Tokwa't Baboy | [A Bowl of Tokwa't Baboy.jpg](https://commons.wikimedia.org/wiki/File:A_Bowl_of_Tokwa%27t_Baboy.jpg) | Ralff Nestor Nacor | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `tortang-talong.jpg` | Tortang Talong with Rice | [Tortang Talong, Apr 2026.jpg](https://commons.wikimedia.org/wiki/File:Tortang_Talong,_Apr_2026.jpg) | Ralff Nestor Nacor | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `turon.jpg` | Turon (3 pcs) | [Turon na Saging.jpg](https://commons.wikimedia.org/wiki/File:Turon_na_Saging.jpg) | Herbertkikoy | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| `ube-halaya.jpg` | Ube Halaya | [Ube halaya - mashed purple yam (Philippines) 01.jpg](https://commons.wikimedia.org/wiki/File:Ube_halaya_-_mashed_purple_yam_(Philippines)_01.jpg) | Obsidian Soul | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `yema-cake.jpg` | Yema Cake (8 inch), Yema Cake (slice) | [Yema cake.jpg](https://commons.wikimedia.org/wiki/File:Yema_cake.jpg) | Roderick Suñaz Sumalinog | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
