# Défi 2 · La formule — design

## Intention

« On a une formule sur l'ardoise. La caisse devrait s'en occuper toute seule. »

L'ardoise : **entrée + plat** ou **plat + dessert** à 19 € ; **entrée + plat + dessert** à 24 €. L'addition applique la formule sans aucune action du serveur, sous forme de ligne de remise négative juste avant le total.

## Décisions (validées avec l'utilisateur)

- **Automatique** : aucune action du serveur, aucun bouton.
- **Autant de formules que possible** sur une même addition, en retenant la combinaison **la plus favorable au client** sur toute la table. La caisse ne sait pas qui a mangé quoi : elle peut croiser les plats de plusieurs convives, c'est assumé.
- **Approche 1 : tout dans l'API.** La caisse ne change pas : elle affiche déjà les lignes de `bill.lines` et colore celles au montant négatif.

## Règles (mes choix, présentés à l'utilisateur sans objection)

- Seuls les plats `set_menu = 1` sont éligibles, selon leur catégorie `starter` / `main` / `dessert`. Foie gras, entrecôte et boissons : jamais.
- Seules les lignes envoyées et non annulées comptent (déjà le filtre de `readBill`).
- Une quantité N compte pour N plats.
- Une formule n'est jamais appliquée si elle ne fait rien gagner (ex. croque 11 € + Tatin 8 € = 19 € → pas de formule).
- À économie égale : le moins de formules possible, puis la préférence entrée + plat + dessert > entrée + plat > plat + dessert.
- **Une ligne par type de formule**, quantité = nombre de formules de ce type, montant = économie totale de ce type (négatif) :
  - `Formule entrée + plat + dessert`
  - `Formule entrée + plat`
  - `Formule plat + dessert`
- Ordre : les plats (ordre actuel), puis les lignes de formule dans l'ordre ci-dessus, puis le total. `total` = somme de toutes les lignes.

## Calcul

Chaque formule consomme exactement un plat principal. On énumère le nombre de formules de chaque type `(a, b, c)` avec `a + b + c ≤ plats`, `a + b ≤ entrées`, `a + c ≤ desserts`. Pour un triplet donné, l'économie est maximale en affectant les plats éligibles **les plus chers** de chaque catégorie : économie = somme des prix affectés − (24 a + 19 b + 19 c). On garde le meilleur triplet selon les règles ci-dessus. Le découpage par ligne affecte les plus chers aux formules à trois plats, puis entrée + plat, puis plat + dessert.

## Où

- `src/domain/setMenu.ts` (nouveau) : prix de l'ardoise (constantes 1900 / 2400), calcul des formules, fonction pure.
- `src/domain/bill.ts` : `SlipLine` gagne `category` et `setMenu` ; `computeSlip` ajoute les lignes de formule ; `readBill` lit `dishes.category` et `dishes.set_menu`.
- **Non touchés** : `readMenu`, `types.ts` (le type `BillLine` suffit), le test « the menu exposes neither… », `schema.sql`, la caisse.

## Effets sur le service en cours (`data/service.sql`)

| Table (commande) | Formules | Avant | Après |
|---|---|---|---|
| 5 (5) | 1 × entrée + plat + dessert (salade, blanquette, fondant) −9,00 € | 72,50 € | **63,50 €** |
| 2 (3) | 2 × plat + dessert (poisson + Tatin, pad thaï + Tatin) −10,50 € | 48,50 € | 38,00 € |
| 6 (1) | 1 × entrée + plat + dessert (œuf, blanquette, Tatin) −5,00 € | 73,50 € | 68,50 € |
| 1 (2) | 1 × entrée + plat + dessert (soupe, croque, Tatin) −2,50 € | 62,50 € | 60,00 € |

Le test `table 5: bill of 72,50 €` de `test/service.test.ts` est **changé délibérément** : 63,50 €, 7 lignes.

## Approches écartées

- **Calcul dans la caisse** : le total encaissé et le filet d'acceptation passent par l'API ; deux calculs à maintenir.
- **Formules en base** (table `set_menus`) : trop lourd pour deux prix, et `schema.sql` est convoité par les sessions allergie et rupture.

## Non-objectifs

- Pas de formule choisie ou retirée à la main par le serveur.
- Pas d'affichage de la formule à la commande ni en cuisine.
- Pas de mention des plats inclus dans la ligne de formule.
