# Kto jest synem kogo?

Prosta aplikacja webowa do tworzenia i przeglądania drzewa rodzinnego. Możesz dodawać krewnych, wpisywać ich imiona, zmieniać nazwy relacji i drukować drzewo.

## Uruchomienie

Otwórz `index.html` w nowoczesnej przeglądarce. Aplikacja nie wymaga instalacji ani dodatkowego serwera.

## Obsługa

- Wybierz osobę i dodaj jej krewnego przyciskami w panelu.
- Wpisz imię wybranej osoby. Płeć osoby początkowej można zmienić w panelu.
- Kliknij osobę prawym przyciskiem, aby ukryć ją wraz z jej gałęzią. Ukryte osoby można przywrócić z listy zwiniętych gałęzi.
- Kliknij krawędź gałęzi (obszar trafienia sięga 10 px po obu stronach), aby ją zwinąć. Możesz też wybrać osobę i użyć „Zwiń gałąź”. Zwijaj osobne gałęzie, np. rodziców żony lub męża, bez ukrywania ich rodzeństwa. Ukryte gałęzie rozwiniesz z listy w panelu.
- „Przerysuj drzewo” ponownie rozmieszcza widoczne osoby i dopasowuje układ do ekranu. Łączniki omijają osoby i pozostają proste, jeśli nie ma osoby na ich drodze.
- Po zmianie układu trasy łączników odświeżają się automatycznie. Podczas przeciągania osoby trasy aktualizują się z krótkim opóźnieniem i są dopasowywane przy puszczeniu. Połączenia rodzeństwa wychodzą górą, małżeństwa bokami, a rodzic-dziecko dołem rodzica i górą dziecka; przy dwóch rodzicach linia dziecka łączy się ze środkiem linii między nimi.
- „Wypełnij drzewo” dodaje puste osoby dla relacji do wybranego stopnia. Przycisk „Dodaj relacje z tabeli” na dole panelu dopisuje brakujących krewnych i powinowatych do 6. stopnia, nie usuwając już dodanych osób.
- Przeciągaj puste miejsce, aby przesunąć całe drzewo, i powiększaj je kółkiem myszy. Przytrzymaj Shift i klikaj osoby, aby dodawać je do zaznaczenia lub z niego usuwać; przeciągnięcie zaznaczonej osoby przesuwa zaznaczoną grupę po siatce 20 px, bez przemieszczania pozostałych. Łączniki dopasowują się do nowych pozycji, prowadząc wyłącznie poziomo i pionowo z załamaniami 90°. Przycisk przy panelu pozwala go zwinąć lub rozwinąć.
- W sekcji „Dane drzewa (JSON)” wklej JSON i wybierz „Zastosuj JSON” albo zaimportuj plik. „Eksportuj JSON” pobiera plik z aktualnym drzewem.
- „Drukuj na A4” otwiera okno drukowania.

W stopce widoczna jest data modyfikacji wersji strony opublikowanej na GitHub Pages.

JSON opisuje płeć osoby początkowej i imiona według ścieżek relacji, na przykład:

```json
{
  "sex": "female",
  "names": {
    "me": "Anna",
    "mother": "Maria",
    "mother.sister": "Ewa"
  },
  "terms": {
    "set": {
      "MZ": {
        "old": "ciocia",
        "en": "aunt"
      }
    },
    "del": []
  }
}
```

W ścieżkach można używać relacji `father`, `mother`, `brother`, `sister`, `husband`, `wife`, `son` i `daughter`. Dodatkowe osoby oznacza się np. `brother[2]`; `son(2)` oznacza syna z drugim partnerem, a `son(0)` — syna bez drugiego rodzica. Pole `terms` przechowuje nadpisane nazwy relacji (`set`) i usunięte nazwy (`del`), dzięki czemu są odtwarzane przy imporcie.

## Prywatność danych

Drzewo pozostaje w pamięci otwartej karty — aplikacja nie zapisuje go automatycznie w przeglądarce ani nie wysyła do serwera. Po zamknięciu lub odświeżeniu karty niezapisane zmiany zostaną utracone. Zachowaj je przez eksport do pliku JSON. Plik może zawierać dane osobowe; przechowuj go i udostępniaj ostrożnie.
