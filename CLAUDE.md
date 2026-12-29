# Egzekutor: zasady projektu

Osobisty rejestr zadań jednej osoby. Każda sprawa ma termin i osobę, a zaległości przychodzą codziennie rano mailem.

## Współpraca
- Właściciel nie jest programistą. Pisz po polsku, prosto; gdy ma coś kliknąć, podaj ścieżkę krok po kroku.
- Polecenia, testy i poprawki wykonuj sam. Właściciela angażuj tylko do konta, hasła lub decyzji.
- Pracuj etapami. Po etapie: testy, commit, opis w maks. 5 zdaniach (co działa, jak sprawdzić), potem czekaj na „dalej”.
- Ustawienia GitHub, Supabase i Gmail sprawdzaj w aktualnej dokumentacji.
- Nie mów, że coś działa, jeśli tego nie uruchomiono. Braki w sprawdzeniu nazwij wprost.
- Nic spoza zakresu; pomysły do POMYSLY.md. Poza zakresem: AI w aplikacji, czytanie poczty, Outlook, kalendarz, inni użytkownicy, płatne usługi. Gdy coś ma kosztować: stop i pytanie.

## Architektura
- TypeScript + Vite, statyczna PWA na GitHub Pages. React tylko z jednozdaniowym uzasadnieniem.
- Supabase (plan darmowy), logowanie mailem i hasłem.
- Poranny mail: GitHub Actions + Gmail SMTP z hasłem aplikacji.

## Bezpieczeństwo (bez wyjątków)
- Traktuj repozytorium jak publiczne: żadnych prawdziwych zadań, nazwisk, adresów ani kluczy w kodzie, testach, commitach i logach.
- Dane testowe tylko zmyślone („Klient Testowy A”, „Jan Przykładowy”). Nie proś o dane firmy.
- RLS na wszystkich tabelach: zalogowany tylko swoje wiersze, niezalogowany nic. Musi to sprawdzać test.
- Uprawnienia do tabel (GRANT) nadawaj jawnie w migracji; nie licz na domyślne.
- Po utworzeniu konta właściciela rejestracja nowych użytkowników wyłączona.
- W przeglądarce tylko klucz publishable. Klucz secret tylko w GitHub Actions. Nie używaj anon ani service_role.
- Klucz secret omija RLS, więc skrypt maila zawsze filtruje po APP_USER_ID.
- Sekrety wpisuje właściciel na stronie GitHub lub przez `gh secret set`. Nigdy w rozmowie ani w plikach.
- `.env` w .gitignore, w repo tylko `.env.example` bez wartości. Przed każdym push sprawdź, czy nie ma sekretów.
- Wpisy użytkownika wyświetlaj jako zwykły tekst; w mailu HTML zabezpieczaj.
- Logi Actions: tylko liczby.
- Sekrety: SUPABASE_URL, SUPABASE_SECRET_KEY, APP_USER_ID, GMAIL_USER, GMAIL_APP_PASSWORD, MAIL_TO.

## Dane
Tabela `tasks`:
- `id`, `user_id`, `created_at`, `updated_at`
- `title`: wymagane, do 160 znaków
- `category`: Oferty, Aktualizacje, Zarządcze, Rekrutacja, Projekty, Marketing, Finanse, Zespół, Prawne, Inne
- `type`: moje, czekam, decyzja
- `who`: wymagane, domyślnie „Ja”
- `due`: wymagany; `due_first`: ustawiany raz, potem niezmienny
- `priority`: 3 wysoki, 2 średni, 1 niski
- `next_step`, `start_when`, `measure`, `note`
- `check_on`: dla czekam domyślnie dzień roboczy przed terminem, nie wcześniej niż dziś
- `status`: open, done, dropped; `done_on`
- `moves`, `last_move_on`, `last_move_reason`, `nudges`, `last_nudge_on`

Tabela `mail_log`: (user_id, date) unikalne, stan sending/sent/failed, godzina, liczba zaległych.

Pola obowiązkowe wymuszaj także w bazie. Daty kalendarzowe bez godziny. „Dziś” zawsze w Europe/Warsaw.

## Reguły aplikacji
- Góra strony: po terminie, na dziś, u innych, % w pierwszym terminie z 30 dni; pole „Co wpadło?” i „Dodaj”. Jedna linia = jedno zadanie.
- Rozpoznawane daty: dziś, jutro, pojutrze, dni tygodnia (najbliższy po dzisiejszym), 15.01, 15.01.2027. Data bez roku, która minęła = następny rok.
- Po dodaniu formularz: zadanie, kto, termin (Dziś, Jutro, Piątek, Za tydzień), pierwszy krok, miernik; reszta pod „Więcej”.
- Bez terminu i osoby nie ma zapisu. Data z przeszłości przy nowym zadaniu i zmianie terminu: odrzucona z komunikatem o sprawdzeniu roku.
- Zakładka „Dziś”: karta „Najpierw to”, potem Po terminie, Na dziś, Sprawdź u innych (check_on ≤ dziś), Najbliższe 7 dni. Każde zadanie najwyżej raz.
- Punkty: priorytet × 10; po terminie 25 + dni (dni maks. 30), na dziś 20, do 3 dni 12, do 7 dni 6; decyzja 10, moje 8, czekam 0; przesunięcia × 4. Remis: wcześniejszy termin, potem starsze. Czekam w „Najpierw to” tylko, gdy nie ma innych.
- „Wszystkie”: wyszukiwarka i filtr kategorii.
- „U innych”: czekam pogrupowane po osobach, najpierw te z największą liczbą zaległych.
- „Rozliczenie”: zrobione w 7 dni, % w pierwszym terminie, wisi po terminie, przesunięte w 7 dni; „Kopiuj rozliczenie” i „Pobierz CSV” (UTF-8 z BOM, średnik, ochrona przed formułami).
- W pierwszym terminie = done_on ≤ due_first.
- Zrobione i Odpuść: jedno kliknięcie, cofnięcie przez 8 s.
- Przesuń: nowa data od dziś i jedno zdanie, dlaczego. Późniejszy termin przez edycję to też przesunięcie. Gdy moves ≥ 2: „Przesunięte już X razy. Zrób teraz 15 minut, oddaj komuś albo odpuść świadomie.”
- Monit: tekst z szablonu do skopiowania (życzliwe zdanie, potem co, na kiedy, kto). Po skopiowaniu nudges + 1, check_on za 2 dni robocze. Aplikacja nigdy nie pisze do innych.
- Wygląd: od 360 px, bez przewijania w bok, przyciski min. 44 px, jasny i ciemny motyw, jeden akcent dla „Najpierw to”, obsługa klawiatury, polskie komunikaty. Bez internetu: komunikat, że nie zapisano, tekst nie ginie.

## Poranny mail
- Odbiorca wyłącznie MAIL_TO. Codziennie 6:23 i zapasowo 7:23, `timezone: "Europe/Warsaw"`.
- Kolejność: zapis sending, wysyłka, zapis sent. Zapas nic nie robi przy sent; ponawia przy failed lub sending starszym niż 30 min. Dwa maile jednego dnia to błąd.
- workflow_dispatch: `podglad` (nic nie wysyła) i `test` (dopisek TEST, nie blokuje normalnego).
- Temat: „Egzekutor: 3 po terminie, 2 na dziś” albo „Egzekutor: czysto na dziś”.
- Treść (jeden ekran telefonu): Najpierw to (zadanie, krok, termin); Po terminie (do 5, osoba, dni, „i jeszcze X”); Na dziś; Sprawdź dziś u innych wg osób; w poniedziałek wynik 7 dni i %; przycisk „Otwórz Egzekutora”.
- 3 dni bez nowego zadania: jedno zdanie, że aplikacja nie dostaje nowych spraw.
- Od 45. dnia bez commita stopka: za ile dni GitHub wyłączy harmonogram (60 dni) i co zrobić.
- HTML i zwykły tekst, bez AI. Błąd kończy workflow na czerwono.

## Testy (na GitHub przy każdej zmianie)
Daty (przełom roku, 29 lutego), punkty i „Najpierw to”, listy bez powtórzeń, % w pierwszym terminie, dni robocze, blokada drugiego maila, mail bez zadań i z tytułem `<img src=x onerror=alert(1)>`, reguły dostępu w bazie.

## Odbiór
1. Te same zadania na telefonie i komputerze po zalogowaniu.
2. „Oferta testowa na jutro” na telefonie w < 20 s, po odświeżeniu widoczna na komputerze.
3. Brak terminu i data z zeszłego roku: jasny komunikat.
4. Trzecie przesunięcie pokazuje ostrzeżenie, % się nie poprawia.
5. Tryb test wysyła mail czytelny na telefonie.
6. Następnego ranka dokładnie jeden mail.
7. Okno prywatne bez logowania: żadnych danych.

## Etapy
0. Plan. 1. Aplikacja na zmyślonych danych, bez bazy. 2. Baza i logowanie. 3. GitHub Pages i telefon. 4. Poranny mail: podgląd, test, harmonogram. 5. Odbiór i README.md po polsku (używanie, brak maila, wznowienie bazy, kopia danych, usunięcie wszystkiego).

## Decyzje po Etapie 0
- Repozytorium prywatne do Etapu 3, potem publiczne (darmowe GitHub Pages tego wymaga).
- Pracujemy w chmurze. Sekrety właściciel wpisuje na stronie GitHub.
- Na górze aplikacji ma być ostrzeżenie „Dziś nie wyszedł poranny mail”, liczone z `mail_log` (Etap 4).
- Skrypt maila robi kilka zapytań do bazy dziennie, bo jeden odczyt może nie wystarczyć, by projekt nie zasnął.
- Gdy mail wyszedł, a zapis `sent` się nie udał, zapas może wysłać drugi. Wybrano to zamiast ryzyka braku maila.

## Decyzje z Etapu 1
- Bez Reacta: kilka ekranów dla jednej osoby.
- Obliczenia są w `src/core` (czyste funkcje, testy w `tests`), ekrany w `src/ui` i `src/main.ts`, zapis za interfejsem `Store`.
- Zadanie z karty „Najpierw to” nie powtarza się na listach poniżej.
- Osoba inna niż „Ja” ustawia typ czekam, chyba że typ wybrano ręcznie. Czekam nie może mieć osoby „Ja”.
- Dni robocze pomijają weekendy i polskie święta.
- Późniejszy termin przez edycję też wymaga powodu. Termin wcześniejszy nie jest przesunięciem.

## Decyzje z Etapu 2
- Schemat i reguły: `supabase/migrations`. Właściciel wkleja plik w SQL Editor. Kolejne zmiany to nowe pliki, istniejących nie edytuj.
- Baza sama ustawia `due_first` i liczy `moves`; aplikacja nie może tego obejść.
- Aplikacja nie usuwa wierszy (brak uprawnienia DELETE).
- Adres bazy i klucz publishable są w GitHub Variables (`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`), nie w kodzie. Bez nich budowana jest wersja pokazowa.
- Zapis sprawdza `updated_at`, żeby stara karta nie nadpisała zmian z innego urządzenia.
- `tests/db.test.ts` sprawdza reguły na Postgresie w pamięci, a workflow „Dostęp do bazy” prawdziwą bazę oczami obcej osoby.

## Decyzje z Etapu 3
- Publikacja: `.github/workflows/publikacja.yml` przy każdej zmianie na `main`. Najpierw testy i sprawdzenie bazy oczami obcej osoby, dopiero potem Pages. Bez zmiennych bazy publikacja się nie uda (nie wystawiamy wersji pokazowej).
- Service worker przechowuje tylko pliki aplikacji, nigdy zadania. Nagłówek CSP pozwala łączyć się wyłącznie z naszą bazą.
