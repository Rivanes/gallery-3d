# Galeria 3D 1.4.11

Wgraj samodzielny GLB do assets na gałęzi main. Podczas publikacji GitHub Actions renderuje pierwszy kadr 640 × 640 w Chrome i umieszcza go w assets/previews w opublikowanej witrynie. Nie zapisuje zmian w repozytorium. Obraz PNG, JPG, WebP lub AVIF o tej samej nazwie co model ma pierwszeństwo. Usuń go, jeśli chcesz korzystać z automatycznej miniatury.

Lokalnie użyj Node 22 lub nowszego, Edge na Windows albo Chrome na macOS i Linux. Uruchom npm install, następnie npm start. Po zmianie plików uruchom ponownie npm start. Gotowe obrazy są indeksowane według zawartości GLB i wersji renderera.

W razie błędu renderowania sprawdź nazwę ostatniego modelu w logu Actions. Błąd zatrzymuje publikację i pozostawia poprzednią wersję strony.