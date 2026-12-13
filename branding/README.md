# Onward — Icon Kit

Konsep **A · Milestone**, warna **Midnight**.

| Elemen | Warna |
|---|---|
| Latar ikon app | `#0B1220` |
| Cincin (di latar gelap) | `#FFFFFF` |
| Titik (di latar gelap) | `#2DD4BF` |
| Cincin (di latar terang) | `#0B3A6E` |
| Titik (di latar terang) | `#0D9488` |

## Isi folder

- `svg/` — file master vektor
  - `onward-icon-square.svg`: ikon app full-bleed (untuk store/iOS, sistem yang membulatkan sudut)
  - `onward-icon-rounded.svg`: ikon dengan sudut membulat (untuk web, presentasi, dokumen)
  - `onward-icon-light.svg`: versi tile putih (nomor 5)
  - `onward-mark-on-light.svg` / `onward-mark-on-dark.svg`: logo transparan tanpa kotak
  - `onward-mark-mono-black.svg` / `onward-mark-mono-white.svg`: satu warna
- `png-transparan/` — logo transparan dalam 256, 512 dan 1024 px
- `ios/AppIcon.appiconset/` — langsung ditaruh di `Assets.xcassets` (Xcode 14+ cukup 1 file 1024 px, tanpa alpha)
- `ios/legacy-sizes/` — ukuran lama kalau project masih butuh
- `android/res/` — salin isinya ke `app/src/main/res/`
  - adaptive icon (foreground + background `#0B1220`) dan layer monochrome untuk themed icon Android 13+
  - `ic_launcher.png` / `ic_launcher_round.png` untuk Android lama
- `android/play-store-512.png` — ikon listing Google Play
- `favicon/` — taruh di root web, lalu tempel isi `head-snippet.html` ke `<head>`
  - favicon tab browser pakai tile putih nomor 5 dengan garis lebih tebal supaya jelas di 16 px
  - ikon home screen / PWA (apple-touch-icon, 192, 512, maskable) pakai versi Midnight

## Catatan

- Jangan menambah sudut membulat sendiri ke `AppIcon-1024.png`, iOS sudah melakukannya.
- Area aman logo: beri jarak minimal setebal cincin di sekeliling mark.
