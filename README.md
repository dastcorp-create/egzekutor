# Egzekutor

Osobisty rejestr zadań dla jednej osoby. Każda sprawa ma termin i osobę, a zaległości same przychodzą codziennie rano powiadomieniem w telefonie.

**Aplikacja:** https://dastcorp-create.github.io/egzekutor/

W tym repozytorium jest tylko kod. Zadania są w bazie Supabase i widzi je wyłącznie zalogowany właściciel.

## Jak używać

**Dodawanie.** Wpisz sprawę w pole „Co wpadło?”, na przykład „Oferta testowa na jutro”, naciśnij **Dodaj**, potem **Zapisz**. Możesz wkleić kilka linii, każda to osobne zadanie. Aplikacja rozumie: dziś, jutro, pojutrze, dni tygodnia, 15.01 i 15.01.2027. Bez terminu i osoby nie zapisze.

**Cudza sprawa.** W polu „Kto trzyma piłkę” wpisz osobę. Zadanie trafi do zakładki „U innych”, a przy nim pojawi się przycisk **Monit** z gotowym tekstem do skopiowania. Aplikacja sama nic do nikogo nie wysyła.

**Zakładki**

| Zakładka | Co pokazuje |
|---|---|
| Dziś | Jedno zadanie „Najpierw to”, potem zaległe, dzisiejsze, do sprawdzenia u innych i najbliższe 7 dni |
| Wszystkie | Wyszukiwarka i filtr kategorii, także zadania zamknięte |
| U innych | Sprawy według osób, najpierw te z największą liczbą zaległych |
| Rozliczenie | Wyniki, kopia danych i ustawienie porannego powiadomienia |

**Procent w pierwszym terminie** liczy się od pierwszej obiecanej daty. Przesunięcie terminu go nie poprawia.

**Zrobione** i **Odpuść** możesz cofnąć przez 8 sekund.

**Bez internetu** aplikacja się otworzy, ale nie pokaże zadań i nic nie zapisze. Powie o tym, a wpisany tekst zostanie w polu.

## Gdy poranne powiadomienie nie przyjdzie

Wychodzi o 6:23, a zapasowe uruchomienie jest o 7:23. GitHub czasem się spóźnia, więc odczekaj do 8:00. Potem:

1. **Otwórz aplikację.** Lista w zakładce „Dziś” jest zawsze aktualna.
   - Żółty pasek „Dziś nie wyszło poranne powiadomienie” oznacza problem z wysyłką: idź do punktu 3.
   - Brak paska oznacza, że powiadomienie wyszło, ale telefon go nie pokazał: idź do punktu 2.
2. **Sprawdź telefon.** Ustawienia → Powiadomienia → Egzekutor muszą być włączone. W aplikacji na dole zakładki „Rozliczenie” powinno być „Włączone na tym urządzeniu”. Jeśli nie jest, dotknij **Włącz**.
3. **Sprawdź GitHub.** Otwórz [Poranne powiadomienie](https://github.com/dastcorp-create/egzekutor/actions/workflows/poranne.yml).
   - Napis, że workflow jest wyłączony: kliknij **Enable workflow**.
   - Czerwony znak: kliknij uruchomienie i przeczytaj linię „Poranne powiadomienie: …”.
   - Brak dzisiejszego uruchomienia: GitHub je pominął. Jutro powinno być normalnie.
4. **Wyślij test.** Na tej samej stronie: **Run workflow** → tryb `test` → **Run workflow**. Tryb `podglad` sprawdza połączenia i niczego nie wysyła.

| Komunikat na czerwono | Co zrobić |
|---|---|
| żadne urządzenie nie ma włączonych powiadomień | W aplikacji na telefonie dotknij **Włącz** |
| nic nie dotarło | Wyłącz i włącz powiadomienie w zakładce „Rozliczenie”, potem wyślij test |
| baza, … HTTP … | Baza śpi albo zmienił się klucz. Zobacz następny rozdział |
| brak ustawienia … | Dodaj brakujący sekret: [sekrety repozytorium](https://github.com/dastcorp-create/egzekutor/settings/secrets/actions) |

**Nowy telefon:** dodaj aplikację do ekranu głównego, zaloguj się i dotknij **Włącz**. **Zgubiony telefon:** w Supabase otwórz Table Editor → `push_subs` i usuń jego wiersz, żeby nie pokazywał treści zadań.

## GitHub wyłącza harmonogram po 60 dniach bez zmian

W publicznym repozytorium GitHub robi to sam. Od 45. dnia powiadomienie będzie o tym przypominać. Wystarczy wtedy:

1. Otworzyć [POMYSLY.md](https://github.com/dastcorp-create/egzekutor/blob/main/POMYSLY.md) i kliknąć ołówek.
2. Dopisać dowolną linię (plik jest publiczny, więc bez danych firmy).
3. Kliknąć **Commit changes**.

## Jak wznowić bazę

Darmowy projekt Supabase zasypia przy małym ruchu przez tydzień. Codzienne powiadomienie i używanie aplikacji powinny temu zapobiec, ale nie jest to gwarancja. Supabase ostrzega mailem mniej więcej tydzień wcześniej.

1. Wejdź na [supabase.com/dashboard](https://supabase.com/dashboard) i wybierz projekt `egzekutor`.
2. Kliknij **Resume project** i potwierdź.
3. Odczekaj kilka minut i odśwież aplikację. Zadania powinny być na miejscu.

Na wznowienie jest rok od uśpienia. Potem danych nie odzyskasz w ten sposób.

## Jak pobrać kopię danych

Zakładka **Rozliczenie** → **Pobierz CSV**, najwygodniej na komputerze. Plik otworzysz w Excelu. Rób to na przykład raz w miesiącu: to Twoja jedyna własna kopia. Aplikacja nie umie wczytać tego pliku z powrotem.

## Hasło i konto

Nie usuwaj swojego konta w Supabase (Authentication → Users). Razem z nim znikną wszystkie zadania. Ekran logowania nie ma odzyskiwania hasła, więc trzymaj je w menedżerze haseł.

## Jak wszystko usunąć

Tego nie da się cofnąć. Najpierw pobierz CSV.

1. W aplikacji na telefonie: **Rozliczenie** → **Wyłącz** powiadomienie, potem **Wyloguj** i usuń ikonę z ekranu.
2. W Supabase: **Project Settings** → **General** → **Delete project**. Znikają zadania i konto.
3. Na GitHubie: [ustawienia repozytorium](https://github.com/dastcorp-create/egzekutor/settings) → **Danger Zone** → **Delete this repository**. Znikają kod, strona, harmonogram i sekrety.

## Dla osoby technicznej

- `npm ci`, `npm run dev` (bez pliku `.env` działa wersja pokazowa na zmyślonych danych), `npm test`, `npm run build`.
- Zasady projektu i decyzje: `CLAUDE.md`. Schemat bazy i reguły dostępu: `supabase/migrations`.
- Zmienne GitHub: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`. Sekrety: `SUPABASE_SECRET_KEY`, `APP_USER_ID`.
- Publikacja po każdej zmianie na `main`: testy, sprawdzenie bazy oczami obcej osoby, wystawienie strony, sprawdzenie strony.
