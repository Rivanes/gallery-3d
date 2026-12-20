# Galeria 3D 1.4.2

## Dodawanie modeli
W folderze assets umieść samodzielny plik GLB i miniaturę o identycznej nazwie bazowej, np. Ring 01.glb i Ring 01.webp. Obsługiwane miniatury to PNG, JPG, JPEG, WebP i AVIF. Model bez zdjęcia otrzyma kartę z napisem Podgląd 3D. Galeria ma cztery kolumny na komputerze i dwie na telefonie. Kliknięcie karty otwiera pełny widok modelu.

## Test lokalny
Po zainstalowaniu Node.js uruchom w katalogu paczki npm start (lub node serve.mjs). Otwórz http://127.0.0.1:8080. Po dodaniu modeli uruchom serwer ponownie, aby odświeżyć katalog. Nie trzeba instalować bibliotek, ponieważ viewer.js jest już zbudowany.

## GitHub Pages
Wgraj całą rozpakowaną paczkę wraz z ukrytym folderem .github na gałąź main swojego repozytorium. W Settings → Pages → Source wybierz GitHub Actions. Workflow po każdym pushu automatycznie tworzy katalog z plików GLB w assets i publikuje stronę.
Model bezpośrednio można otworzyć przez view.html?model=assets/Ring%2001.glb, a opcja &embed ukrywa interfejs.
Publiczne modele GLB można pobrać z serwera.

## Eksport i podgląd
Używaj samodzielnych, statycznych GLB bez Draco, Meshopt i KTX2. W Blenderze kamienie powinny mieć osobne zamknięte siatki i materiał Diamond lub Colorless, a metal Gold lub Metal. Pion modelu w GLB to +Y. Widok zachowuje zmianę złota żółtego i białego, płynne kadry i obrót. Materiały są zastępowane przez materiały studyjne.

Kod można przebudować przez npm install i npm run build. Three.js oraz three-mesh-bvh są używane na licencjach MIT, treść w THIRD_PARTY.txt.

