// Polish for the trip accounts (Sabina, Jerzy, Ela, Robert). Gabriel switches it on from /admin/, or they pick
// it in Settings. theme.js loads this file only when localStorage "chowaniec_lang" is "pl".
// It swaps the app's own English words for Polish as the page draws them (text and labels), and never touches
// what people write: chat messages, replies and pinned messages stay exactly as sent.
(function () {
  'use strict';
  if (window.ChowaniecI18n) return;

  // ---------- exact phrases ----------
  const D = {
    // sign-in
    'Who’s signing in?': 'Kto się loguje?',
    'Tap your name, then type your passcode. You’ll stay signed in on this phone.': 'Dotknij swojego imienia, a potem wpisz hasło. Ten telefon zapamięta logowanie.',
    'Family': 'Rodzina',
    'Dominican Republic trip': 'Wyjazd na Dominikanę',
    'Signing in as a guest': 'Logowanie jako gość',
    'or type your passcode': 'albo wpisz hasło',
    'Passcode': 'Hasło',
    'Show': 'Pokaż',
    'Hide': 'Ukryj',
    'The family heads (Gabriel, Victoria or Nicole) can tell you your passcode.': 'Hasło poda Ci Gabriel, Victoria lub Nicole.',
    'Sign in': 'Zaloguj się',
    'Signing in…': 'Logowanie…',
    'Make it yours': 'Dopasuj do siebie',
    'Two quick things to keep your account safe. You can skip them and do them later in Settings.': 'Dwie szybkie rzeczy, żeby Twoje konto było bezpieczne. Możesz je pominąć i zrobić później w Ustawieniach.',
    'Choose your own passcode': 'Wybierz własne hasło',
    'Something you’ll remember. At least 4 letters or numbers.': 'Coś, co zapamiętasz. Co najmniej 4 litery lub cyfry.',
    'New passcode': 'Nowe hasło',
    'Type it again': 'Wpisz je jeszcze raz',
    'Show what I typed': 'Pokaż wpisany tekst',
    'Save my passcode': 'Zapisz moje hasło',
    'Saved. Use your new passcode from now on.': 'Zapisane. Od teraz używaj nowego hasła.',
    'Sign in with a glance instead of typing your passcode.': 'Loguj się spojrzeniem zamiast wpisywać hasło.',
    'Done': 'Gotowe',
    'Not now': 'Nie teraz',
    'How big should the text be?': 'Jak duży ma być tekst?',
    'Pick what’s easiest to read. You can change it any time in Settings.': 'Wybierz to, co najłatwiej czytać. Możesz to zmienić w każdej chwili w Ustawieniach.',
    'Normal': 'Normalny',
    'Large': 'Duży',
    'Extra large': 'Bardzo duży',
    'Huge': 'Ogromny',
    'Preview': 'Podgląd',
    'Landed safely! See you all at the beach tomorrow morning.': 'Wylądowaliśmy bezpiecznie! Do zobaczenia jutro rano na plaży.',
    'Continue': 'Dalej',
    'That passcode didn’t work. Check it and try again.': 'To hasło nie pasuje. Sprawdź je i spróbuj jeszcze raz.',
    'Use at least 4 letters or numbers.': 'Użyj co najmniej 4 liter lub cyfr.',
    'The two passcodes don’t match.': 'Hasła nie są takie same.',
    'The two new passcodes don’t match.': 'Nowe hasła nie są takie same.',
    'Someone else already uses that passcode. Choose another.': 'Ktoś inny używa już tego hasła. Wybierz inne.',
    'Too many tries. Wait a few minutes and try again.': 'Za dużo prób. Poczekaj kilka minut i spróbuj ponownie.',
    'Something went wrong.': 'Coś poszło nie tak.',
    'Something went wrong. Please try again.': 'Coś poszło nie tak. Spróbuj jeszcze raz.',
    'Please sign in again.': 'Zaloguj się ponownie.',

    // trip chat
    'Dominican Republic': 'Dominikana',
    'The vacation chat: everyone but Emilia': 'Czat wyjazdowy: wszyscy oprócz Emilii',
    'Connection trouble.': 'Problem z połączeniem.',
    'Retry now': 'Spróbuj teraz',
    'Retry': 'Spróbuj ponownie',
    'Beginning of the family chat': 'Początek rodzinnego czatu',
    'Loading messages…': 'Wczytywanie wiadomości…',
    'Family Group Chat': 'Rodzinny czat',
    'Say hi to the family': 'Przywitaj się z rodziną',
    'Type a message below, or tap + to send a photo.': 'Napisz wiadomość poniżej albo dotknij +, żeby wysłać zdjęcie.',
    'Today': 'Dzisiaj',
    'Yesterday': 'Wczoraj',
    'Photo': 'Zdjęcie',
    'Take a photo': 'Zrób zdjęcie',
    'Video': 'Film',
    'Share live location': 'Udostępnij lokalizację',
    'Message the family': 'Napisz do rodziny',
    'Message': 'Wiadomość',
    'Recording': 'Nagrywanie',
    'Group': 'Grupa',
    'Search messages': 'Szukaj w wiadomościach',
    'From person': 'Od osoby',
    'Anyone': 'Ktokolwiek',
    'From date': 'Od dnia',
    'To date': 'Do dnia',
    'Clear filters': 'Wyczyść filtry',
    'Members': 'Osoby',
    'Notifications': 'Powiadomienia',
    'Mute this chat': 'Wycisz ten czat',
    '1 hour': '1 godzina',
    '8 hours': '8 godzin',
    '1 week': '1 tydzień',
    'Appearance': 'Wygląd',
    'Light': 'Jasny',
    'Dark': 'Ciemny',
    'Auto': 'Automatycznie',
    'Photos': 'Zdjęcia',
    'Photos shared in the chat will show up here.': 'Tutaj pojawią się zdjęcia wysłane na czacie.',
    'Delete this message?': 'Usunąć tę wiadomość?',
    'It will be removed for everyone.': 'Zniknie u wszystkich.',
    'Cancel': 'Anuluj',
    'Delete': 'Usuń',
    'Please sign in again': 'Zaloguj się ponownie',
    'Your session has expired. Enter your passcode to get back to the family chat.': 'Sesja wygasła. Wpisz hasło, żeby wrócić do rodzinnego czatu.',
    'Sign in again': 'Zaloguj się ponownie',
    'You': 'Ty',
    'Online': 'Dostępny',
    'Last seen just now': 'Był(a) tu przed chwilą',
    'Hasn’t opened the chat yet': 'Jeszcze nie otworzył(a) czatu',
    'Not set up yet': 'Jeszcze nie ustawione',
    'Notifications haven’t been switched on for the family site yet. Check back soon.': 'Powiadomienia nie są jeszcze włączone. Sprawdź wkrótce.',
    'Mention': 'Oznacz',
    'Notify the whole family': 'Powiadom całą rodzinę',
    'Call': 'Zadzwoń',
    'Direct message': 'Wiadomość prywatna',
    'Reply': 'Odpowiedz',
    'React': 'Zareaguj',
    'More': 'Więcej',
    'More actions': 'Więcej opcji',
    'Copy': 'Kopiuj',
    'Copy text': 'Kopiuj tekst',
    'Copied': 'Skopiowano',
    'Could not copy': 'Nie udało się skopiować',
    'Edit': 'Edytuj',
    'Pin': 'Przypnij',
    'Unpin': 'Odepnij',
    'Mute': 'Wycisz',
    'Unmute': 'Wyłącz wyciszenie',
    'Mark read': 'Oznacz jako przeczytane',
    'Save': 'Zapisz',
    'Close': 'Zamknij',
    'Send': 'Wyślij',
    'Loading…': 'Wczytywanie…',
    'Calling…': 'Dzwonię…',
    'Message deleted': 'Wiadomość usunięta',
    'Message pinned': 'Wiadomość przypięta',
    'Message unpinned': 'Wiadomość odpięta',
    'Poll closed': 'Ankieta zamknięta',
    'Please choose a photo.': 'Wybierz zdjęcie.',
    'Please choose a video.': 'Wybierz film.',
    'Couldn’t load older messages.': 'Nie udało się wczytać starszych wiadomości.',
    'Couldn’t play that voice message.': 'Nie udało się odtworzyć wiadomości głosowej.',
    'Finding that message…': 'Szukam tej wiadomości…',
    'That message is gone.': 'Tej wiadomości już nie ma.',
    'That message is no longer here.': 'Tej wiadomości już tu nie ma.',
    'Hold on a little longer — that one was too short.': 'Przytrzymaj trochę dłużej, to było za krótkie.',
    'That’s 5 minutes — sending your voice message.': 'Minęło 5 minut, wysyłam wiadomość głosową.',
    'Voice messages aren’t available on this browser.': 'Wiadomości głosowe nie działają w tej przeglądarce.',
    'Nothing new to catch up on.': 'Nic nowego do nadrobienia.',
    'Reading the chat…': 'Czytam czat…',
    'We couldn’t reach the server just now. Check your connection and try again.': 'Nie udało się połączyć z serwerem. Sprawdź internet i spróbuj ponownie.',
    'Try again': 'Spróbuj ponownie',
    'Caption (optional)': 'Podpis (opcjonalnie)',
    'Send a video': 'Wyślij film',
    'Send video': 'Wyślij film',
    'Send photo': 'Wyślij zdjęcie',
    'Notifications are on': 'Powiadomienia są włączone',
    'Notifications are on ✓': 'Powiadomienia są włączone ✓',
    'Notifications are off': 'Powiadomienia są wyłączone',
    'Couldn’t turn on notifications. Please try again.': 'Nie udało się włączyć powiadomień. Spróbuj jeszcze raz.',
    'Couldn’t turn off notifications': 'Nie udało się wyłączyć powiadomień',
    'That didn’t work this time. You can try again from Settings → Notifications.': 'Tym razem się nie udało. Możesz spróbować w Ustawienia → Powiadomienia.',
    'Show original message': 'Pokaż oryginalną wiadomość',
    'Jump to newest': 'Przejdź do najnowszych',
    'Seen': 'Przeczytane',
    'Sent': 'Wysłane',
    'Sending…': 'Wysyłanie…',
    'Not sent. Tap to retry.': 'Nie wysłano. Dotknij, aby ponowić.',
    'Edited': 'Edytowano',
    'edited': 'edytowano',
    'Voice message': 'Wiadomość głosowa',
    'Shared photo': 'Wysłane zdjęcie',

    // location
    'Location': 'Lokalizacja',
    'Live location': 'Lokalizacja na żywo',
    'Loading map…': 'Wczytywanie mapy…',
    'Approximate last spot. The exact one isn’t kept.': 'Przybliżone ostatnie miejsce. Dokładne nie jest zapisywane.',
    'Home safe': 'Bezpiecznie w domu',
    'I’m home safe': 'Jestem bezpiecznie w domu',
    'Send a quick check-in': 'Wyślij krótką wiadomość, że wszystko OK',
    'Share for longer': 'Udostępniaj dłużej',
    'Shared location ended': 'Udostępnianie lokalizacji zakończone',
    'Stop sharing': 'Przestań udostępniać',
    'Tells the chat and stops sharing': 'Daje znać na czacie i kończy udostępnianie',
    'Up to 8 hours': 'Do 8 godzin',
    'Your card shows only a rough last spot': 'Widać tylko przybliżone ostatnie miejsce',
    'You’re sharing your location': 'Udostępniasz swoją lokalizację',
    'You stopped sharing your location.': 'Udostępnianie lokalizacji wyłączone.',
    'The map couldn’t load right now.': 'Mapa się teraz nie wczytała.',
    'The map couldn’t load. Open in Maps still works.': 'Mapa się nie wczytała. Otwieranie w Mapach nadal działa.',
    'Open in Maps': 'Otwórz w Mapach',

    // calls
    'Answer': 'Odbierz',
    'Decline': 'Odrzuć',
    'Stop ringing': 'Przestań dzwonić',
    'Stopped ringing': 'Przestało dzwonić',
    'Everyone declined': 'Wszyscy odrzucili',
    'No answer · they’ll see a missed call': 'Brak odpowiedzi · zobaczą nieodebrane połączenie',
    'This rings everyone in the chat.': 'Zadzwoni do wszystkich na czacie.',
    'Calling is still loading. Try again in a moment.': 'Dzwonienie jeszcze się wczytuje. Spróbuj za chwilę.',
    'Chowaniec call': 'Rozmowa Chowaniec',
    'Join': 'Dołącz',
    'Leave': 'Rozłącz',
    'Leave call': 'Rozłącz',
    'Mute mic': 'Wycisz mikrofon',
    'Unmute mic': 'Włącz mikrofon',
    'Camera off': 'Wyłącz kamerę',
    'Camera on': 'Włącz kamerę',
    'Speaker': 'Głośnik',

    // messages page
    'Messages': 'Wiadomości',
    'The trip chat and your one-to-one conversations.': 'Czat wyjazdowy i Twoje rozmowy prywatne.',
    'Group chats': 'Czaty grupowe',
    'Your conversations': 'Twoje rozmowy',
    'No conversations yet. Pick someone below.': 'Nie masz jeszcze rozmów. Wybierz kogoś poniżej.',
    'Start a conversation': 'Zacznij rozmowę',
    'Say hello': 'Przywitaj się',
    'Nothing to mark.': 'Nie ma czego oznaczać.',
    'Trip chat': 'Czat wyjazdowy',
    'Settings': 'Ustawienia',
    'Back to the trip chat': 'Wróć do czatu wyjazdowego',
    'Pin, mute or mark read': 'Przypnij, wycisz lub oznacz jako przeczytane',
    'Pinned': 'Przypięte',
    'Muted': 'Wyciszone',
    'Chats': 'Czaty',
    'Main': 'Menu',

    // settings
    'Text size, notifications and signing out.': 'Wielkość tekstu, powiadomienia i wylogowanie.',
    'Your name comes from your passcode, so it shows up the same way in group chat, notes and meetings.': 'Twoje imię wynika z hasła, więc wszędzie wyświetla się tak samo.',
    'Text size': 'Wielkość tekstu',
    'Vibration feedback': 'Wibracje',
    'A small buzz (or a tap on iPhone) when you react, send or press and hold.': 'Lekka wibracja, gdy reagujesz, wysyłasz albo przytrzymujesz.',
    'Push notifications': 'Powiadomienia',
    'Turn them on, choose what you hear about, set quiet hours and manage your devices.': 'Włącz je, wybierz o czym chcesz wiedzieć, ustaw ciszę nocną i zarządzaj urządzeniami.',
    'Checking…': 'Sprawdzam…',
    'Security': 'Bezpieczeństwo',
    'Signed in on this device': 'Zalogowano na tym urządzeniu',
    'You stay signed in here for up to 180 days, or until you sign out.': 'Logowanie trwa tu do 180 dni albo do wylogowania.',
    'Sign out': 'Wyloguj',
    'Your notification devices': 'Twoje urządzenia z powiadomieniami',
    'See and remove the phones and computers that receive your notifications.': 'Zobacz i usuń telefony i komputery, które dostają powiadomienia.',
    'You’re using the passcode the family gave you. Choose your own to keep your account safe.': 'Używasz hasła od rodziny. Wybierz własne, żeby konto było bezpieczne.',
    'Change': 'Zmień',
    'Current passcode': 'Obecne hasło',
    'New passcode (at least 4 letters or numbers)': 'Nowe hasło (co najmniej 4 litery lub cyfry)',
    'Type the new one again': 'Wpisz nowe jeszcze raz',
    'Save new passcode': 'Zapisz nowe hasło',
    'Saving signs you out on your other phones and computers. Sign in there with the new passcode.': 'Zapisanie wyloguje Cię na innych telefonach i komputerach. Zaloguj się tam nowym hasłem.',
    'New passcode saved': 'Nowe hasło zapisane',
    'Turn on': 'Włącz',
    'Remove': 'Usuń',
    'Remove this? You’ll sign in with your passcode on that phone.': 'Usunąć? Na tamtym telefonie zalogujesz się hasłem.',
    'Install the app': 'Zainstaluj aplikację',
    'Trophies': 'Trofea',
    'Your level, XP and achievements.': 'Twój poziom, XP i osiągnięcia.',
    'Add Chowaniec to your phone\'s home screen.': 'Dodaj Chowaniec do ekranu głównego telefonu.',
    'Add Chowaniec to your phone’s home screen.': 'Dodaj Chowaniec do ekranu głównego telefonu.',
    'Language': 'Język',
    'English': 'English',
    'Polski': 'Polski',
    'Passcode and language for this phone.': 'Hasło i język na tym telefonie.',
    'What to hear about': 'O czym powiadamiać',
    'This is your own choice and follows you to every device.': 'To Twój wybór i obowiązuje na wszystkich urządzeniach.',
    'Everything': 'Wszystko',
    'New group messages, @mentions and replies from Chowaniec AI.': 'Nowe wiadomości, oznaczenia i odpowiedzi.',
    'Only when I’m mentioned': 'Tylko gdy ktoś mnie oznaczy',
    '@you, @everyone and replies to you. No notice for ordinary messages.': 'Oznaczenia i odpowiedzi do Ciebie. Bez powiadomień o zwykłych wiadomościach.',
    'Nothing': 'Nic',
    'Stay signed up, but don’t send me any notifications.': 'Nie wysyłaj mi żadnych powiadomień.',
    'Quiet hours': 'Cisza nocna',
    'Pause notifications at night': 'Wstrzymaj powiadomienia w nocy',
    'Nothing is sent to you during these hours. Messages are still waiting in the chat.': 'W tych godzinach nic nie przychodzi. Wiadomości czekają na czacie.',
    'From': 'Od',
    'Until': 'Do',
    'to': 'do',
    'Your devices': 'Twoje urządzenia',
    'Phones and computers that get your notifications.': 'Telefony i komputery, które dostają powiadomienia.',
    'No devices yet. Turn on notifications above to add this one.': 'Brak urządzeń. Włącz powiadomienia powyżej, żeby dodać to.',
    'Back to Settings': 'Wróć do Ustawień',
    'Send a test notification': 'Wyślij próbne powiadomienie',
    'Turn off': 'Wyłącz',
    'This device': 'To urządzenie',

    // get the app
    'Get the app': 'Pobierz aplikację',
    'Phone & computer': 'Telefon i komputer',
    'Chowaniec on your home screen': 'Chowaniec na ekranie głównym',
    'Installed': 'Zainstalowano',
    'Not opened as the app': 'Nie otwarto jako aplikacja',
    'Signed in as': 'Zalogowano jako',
    'Step one': 'Krok pierwszy',
    'Step two': 'Krok drugi',
    'Step three': 'Krok trzeci',
    'Steps for each device': 'Kroki dla każdego urządzenia',
    'Computer': 'Komputer',
    'Turn on notifications': 'Włącz powiadomienia',
    'Check again': 'Sprawdź ponownie',
    'You\'re all set': 'Wszystko gotowe',
    'Questions': 'Pytania',
    'Good to know': 'Warto wiedzieć',
    'Back to home': 'Wróć',

    // offline
    'You\'re offline': 'Brak internetu',
    'You’re offline': 'Brak internetu',
    'Will send when online': 'Wyślemy, gdy wróci internet',
    'Could not reach the server. Check your connection.': 'Brak połączenia z serwerem. Sprawdź internet.',
    'Chowaniec needs an internet connection for this page. Check your connection and try again.': 'Ta strona potrzebuje internetu. Sprawdź połączenie i spróbuj ponownie.',

    // Gabriel's prompts and screens (account-sync.js)
    'From Gabriel': 'Od Gabriela',
    'A message from Gabriel': 'Wiadomość od Gabriela',
    'Install the Chowaniec app': 'Zainstaluj aplikację Chowaniec',
    'It puts Chowaniec on your home screen like a normal app, so it’s always one tap away.': 'Chowaniec pojawi się na ekranie głównym jak zwykła aplikacja, zawsze pod ręką.',
    'Install now': 'Zainstaluj teraz',
    'I did it': 'Zrobione',
    'Later': 'Później',
    'Open this page in': 'Otwórz tę stronę w',
    '(the blue compass).': '(niebieski kompas).',
    'Tap': 'Dotknij',
    'Share': 'Udostępnij',
    'at the bottom of the screen. On newer iPhones, tap': 'na dole ekranu. Na nowszych iPhone’ach najpierw dotknij',
    'first.': '.',
    'Scroll down and tap': 'Przewiń w dół i dotknij',
    'Add to Home Screen': 'Do ekranu początkowego',
    'Add to Home screen': 'Dodaj do ekranu głównego',
    'Add': 'Dodaj',
    'in the top right corner.': 'w prawym górnym rogu.',
    'Open': 'Otwórz',
    'from your home screen. Always use that icon from now on.': 'z ekranu głównego. Od teraz zawsze używaj tej ikony.',
    'Tap the three dots': 'Dotknij trzech kropek',
    'Install app': 'Zainstaluj aplikację',
    '(or': '(lub',
    '), then': '), potem',
    'Install': 'Zainstaluj',
    'Then you’ll hear about new messages and calls from the family, even when the app is closed.': 'Wtedy dowiesz się o nowych wiadomościach i połączeniach od rodziny, nawet gdy aplikacja jest zamknięta.',
    'On iPhone, notifications only work in the installed app. Install it first:': 'Na iPhonie powiadomienia działają tylko w zainstalowanej aplikacji. Najpierw ją zainstaluj:',
    'Then open it from your home screen and you’ll see this again.': 'Potem otwórz ją z ekranu głównego, a to okienko pojawi się ponownie.',
    'Notifications are blocked. Open the iPhone': 'Powiadomienia są zablokowane. Otwórz na iPhonie aplikację',
    'app, tap': ', dotknij',
    ', tap': ', dotknij',
    ', and turn on': 'i włącz',
    'Allow Notifications': 'Pozwalaj na powiadomienia',
    '. Then come back here.': '. Potem wróć tutaj.',
    'Notifications are blocked. Press and hold the Chowaniec icon, tap': 'Powiadomienia są zablokowane. Przytrzymaj ikonę Chowaniec, dotknij',
    'App info': 'Informacje o aplikacji',
    'and switch them on. Then come back here.': 'i włącz je. Potem wróć tutaj.',
    'I turned them on': 'Już są włączone',
    'When your phone asks, tap Allow.': 'Gdy telefon zapyta, dotknij Zezwól.',
    'Done! Notifications are on.': 'Gotowe! Powiadomienia są włączone.',
    'Your phone blocked notifications. Ask Gabriel to help you switch them back on.': 'Telefon zablokował powiadomienia. Poproś Gabriela o pomoc.',
    'That didn’t work. Try again in a moment.': 'Nie udało się. Spróbuj za chwilę.',
    'They still look blocked. Follow the steps above, then try again.': 'Nadal są zablokowane. Wykonaj kroki powyżej i spróbuj ponownie.',
    'OK': 'OK',
    'Your account is switched off for now': 'Twoje konto jest na razie wyłączone',
    'Gabriel will switch it on once everyone is ready. You don’t need to do anything. This screen will go away by itself.': 'Gabriel je włączy, gdy wszyscy będą gotowi. Nic nie musisz robić. Ten ekran zniknie sam.',
    'Gabriel opened this for you': 'Gabriel otworzył to dla Ciebie',
    'Gabriel refreshed your app': 'Gabriel odświeżył Twoją aplikację',
    'Updating your app…': 'Aktualizuję aplikację…',

    // notification settings
    'Blocked in your browser': 'Zablokowane w przeglądarce',
    'Install the app first': 'Najpierw zainstaluj aplikację',
    'Not supported here': 'Tu nie działa',
    'Notifications are blocked': 'Powiadomienia są zablokowane',
    'Notifications are off on this device.': 'Powiadomienia na tym urządzeniu są wyłączone.',
    'Notifications were blocked. You can change that in your browser.': 'Powiadomienia zostały zablokowane. Możesz to zmienić w przeglądarce.',
    'Off for this device': 'Wyłączone na tym urządzeniu',
    'On for this device': 'Włączone na tym urządzeniu',
    'Fingerprint or face': 'Odcisk palca lub twarz',
    'Face ID': 'Face ID',
    'Couldn’t check right now': 'Nie udało się teraz sprawdzić',
    'Couldn’t load your saved choices.': 'Nie udało się wczytać zapisanych ustawień.',
    'Device removed.': 'Urządzenie usunięte.',
    'No device is signed up yet.': 'Żadne urządzenie nie jest jeszcze dodane.',
    'On iPhone and iPad, notifications only work after Chowaniec is added to your home screen.': 'Na iPhonie i iPadzie powiadomienia działają dopiero po dodaniu Chowaniec do ekranu głównego.',
    'Test sent — it should arrive in a moment.': 'Wysłano próbne powiadomienie, zaraz powinno przyjść.',
    'That didn’t work. Please try again.': 'Nie udało się. Spróbuj ponownie.',
    'This browser can’t do notifications': 'Ta przeglądarka nie obsługuje powiadomień',
    'This device will get the notifications you choose below.': 'To urządzenie dostanie powiadomienia wybrane poniżej.',
    'Try Chrome, Edge, Firefox or Safari (added to your home screen on iPhone).': 'Użyj Chrome, Edge, Firefox lub Safari (na iPhonie dodanego do ekranu głównego).',
    'Turn on notifications on this device?': 'Włączyć powiadomienia na tym urządzeniu?',
    'Waiting for your browser…': 'Czekam na przeglądarkę…',
    'You’ll hear about new family messages and @mentions, even when the app is closed. Your browser will ask you to confirm.': 'Dowiesz się o nowych wiadomościach i oznaczeniach, nawet gdy aplikacja jest zamknięta. Przeglądarka poprosi o potwierdzenie.',
    'Your browser is set to block notifications from Chowaniec, so the box can’t appear. Switch it back on like this:': 'Przeglądarka blokuje powiadomienia od Chowaniec. Włącz je tak:',
    'Your connection or sign-in may have hiccuped.': 'Mogły wystąpić problemy z połączeniem lub logowaniem.',
    'Android phone': 'Telefon z Androidem',
    'Windows computer': 'Komputer z Windows',
    'Device': 'Urządzenie',
    // trip info card
    'Trip info': 'Informacje o wyjeździe',
    'Notification settings': 'Ustawienia powiadomień',
    'Show pinned message': 'Pokaż przypiętą wiadomość',
    'Flights': 'Loty',
    'Hotel': 'Hotel',
    'Plan': 'Plan',
    'Emergency numbers': 'Numery alarmowe',
    'Other': 'Inne',
    'Show trip info': 'Pokaż informacje o wyjeździe',
    'Updated': 'Zaktualizowano',
    // trip countdown, album and announcements
    'Today:': 'Dziś:',
    'The trip starts tomorrow': 'Wyjazd już jutro',
    'Nothing written for today. Enjoy!': 'Na dziś nic nie zaplanowano. Miłego dnia!',
    'Trip photos': 'Zdjęcia z wyjazdu',
    'Chat photos': 'Zdjęcia z czatu',
    'Back to the chat': 'Wróć do czatu',
    'Save all': 'Zapisz wszystko',
    'Loading photos…': 'Wczytywanie zdjęć…',
    'Photo viewer': 'Przeglądanie zdjęć',
    'Save to your phone': 'Zapisz na telefonie',
    'Previous': 'Poprzednie',
    'Next': 'Następne',
    'Pause': 'Pauza',
    'Play': 'Odtwórz',
    'Slideshow': 'Pokaz zdjęć',
    'Best of today': 'Najlepsze z dzisiaj',
    'Latest day': 'Ostatni dzień',
    'Photos and videos sent in the trip chat will show up here, sorted by day.': 'Tutaj pojawią się zdjęcia i filmy z czatu wyjazdu, ułożone według dni.',
    'Photos and videos sent in this chat will show up here.': 'Tutaj pojawią się zdjęcia i filmy z tego czatu.',
    'Showing the most recent photos.': 'Pokazujemy najnowsze zdjęcia.',
    'You’re not in this chat.': 'Nie należysz do tego czatu.',
    'Couldn’t load the photos. Check your connection and try again.': 'Nie udało się wczytać zdjęć. Sprawdź internet i spróbuj ponownie.',
    'Getting it ready…': 'Przygotowuję…',
    'Saved to your downloads.': 'Zapisano w pobranych plikach.',
    'Couldn’t save right now. Try again in a moment.': 'Nie udało się zapisać. Spróbuj za chwilę.',
    'Announcement': 'Ogłoszenie',
    'Got it': 'Rozumiem',
    'You’ve seen this': 'Potwierdzone',
    'Waiting for': 'Czekamy na',
    'Send a reminder': 'Wyślij przypomnienie',
    'Everyone has seen it': 'Wszyscy już potwierdzili',
    'Everyone has already seen it.': 'Wszyscy już potwierdzili.'
  };

  // Face ID words used inside longer sentences.
  const BIO = { 'Face ID': 'Face ID', 'Touch ID': 'Touch ID', 'fingerprint': 'odcisk palca', 'fingerprint or face': 'odcisk palca lub twarz', 'Fingerprint or face': 'Odcisk palca lub twarz', 'face or fingerprint': 'twarz lub odcisk palca' };
  const bio = (w) => BIO[w] || w;
  const MONTHS = { January: 'stycznia', February: 'lutego', March: 'marca', April: 'kwietnia', May: 'maja', June: 'czerwca', July: 'lipca', August: 'sierpnia', September: 'września', October: 'października', November: 'listopada', December: 'grudnia' };
  const MON = { Jan: 'sty', Feb: 'lut', Mar: 'mar', Apr: 'kwi', May: 'maj', Jun: 'cze', Jul: 'lip', Aug: 'sie', Sep: 'wrz', Oct: 'paź', Nov: 'lis', Dec: 'gru' };
  const DAYS = { Mon: 'pon', Tue: 'wt', Wed: 'śr', Thu: 'czw', Fri: 'pt', Sat: 'sob', Sun: 'niedz' };
  const longDate = (s) => s.replace(/(January|February|March|April|May|June|July|August|September|October|November|December) (\d{1,2}), (\d{4})/g, (m, mo, d, y) => `${d} ${MONTHS[mo]} ${y}`);
  const people = (n) => { const k = Number(n); const last = k % 10; const tens = k % 100; return k === 1 ? '1 osoba' : (last >= 2 && last <= 4 && !(tens >= 12 && tens <= 14)) ? `${k} osoby` : `${k} osób`; };
  const plural = (n, one, few, many) => { const k = Number(n); const last = k % 10; const tens = k % 100; return `${k} ${k === 1 ? one : (last >= 2 && last <= 4 && !(tens >= 12 && tens <= 14)) ? few : many}`; };
  const and = (s) => s.replace(/,? and /g, ' i ');

  // ---------- sentences with names, numbers or dates ----------
  const P = [
    [/^(\d+) members$/, (m, n) => people(n)],
    [/^(\d+) online$/, (m, n) => `${n} online`],
    [/^Last seen (\d+) min ago$/, (m, n) => `Był(a) tu ${n} min temu`],
    [/^Last seen today at (.+)$/, (m, t) => `Był(a) tu dzisiaj o ${t}`],
    [/^Last seen yesterday at (.+)$/, (m, t) => `Był(a) tu wczoraj o ${t}`],
    [/^Last seen (\w{3}) (\d{1,2})$/, (m, mo, d) => `Był(a) tu ${d} ${MON[mo] || mo}`],
    [/^Hi, (.+)$/, (m, n) => `Cześć, ${n}`],
    [/^Welcome, (.+)!$/, (m, n) => `Witaj, ${n}!`],
    [/^Not (.+)\? Choose your name$/, (m, n) => `To nie ${n}? Wybierz swoje imię`],
    [/^Message (.+)$/, (m, n) => `Napisz do: ${n}`],
    [/^Call (.+)\?$/, (m, n) => `Zadzwonić: ${n}?`],
    [/^Call this chat$/, () => 'Zadzwoń na ten czat'],
    [/^This rings (.+)\. Anyone who doesn’t have Chowaniec open gets a notification\.$/, (m, l) => `Zadzwoni do: ${and(l)}. Kto nie ma otwartego Chowaniec, dostanie powiadomienie.`],
    [/^This rings (.+)\.$/, (m, l) => `Zadzwoni do: ${and(l)}.`],
    [/^Anyone who doesn’t have Chowaniec open gets a notification\.$/, () => 'Kto nie ma otwartego Chowaniec, dostanie powiadomienie.'],
    [/^Ringing (.+)…$/, (m, l) => `Dzwonię: ${and(l)}…`],
    [/^Group call · (.+)$/, (m, n) => `Rozmowa grupowa · ${n}`],
    [/^(.+) is calling…?$/, (m, n) => `${n} dzwoni…`],
    [/^(.+) is calling you$/, (m, n) => `${n} dzwoni do Ciebie`],
    [/^1 reply$/, () => '1 odpowiedź'],
    [/^(\d+) replies$/, (m, n) => `${n} odpowiedzi`],
    [/^(\d+) unread$/, (m, n) => `${n} nieprzeczytanych`],
    [/^Sign in with (Face ID|Touch ID|fingerprint or face|fingerprint|face or fingerprint)$/, (m, w) => `Zaloguj się przez ${bio(w)}`],
    [/^Use (Face ID|Touch ID|fingerprint or face|fingerprint|face or fingerprint)$/, (m, w) => `Użyj: ${bio(w)}`],
    [/^Turn on (Face ID|Touch ID|fingerprint or face|fingerprint|face or fingerprint)$/, (m, w) => `Włącz: ${bio(w)}`],
    [/^Sign in with (.+) instead of typing your passcode\.$/, (m, w) => `Loguj się przez ${bio(w)} zamiast wpisywać hasło.`],
    [/^Sign in with your fingerprint instead of typing your passcode\.$/, () => 'Loguj się odciskiem palca zamiast wpisywać hasło.'],
    [/^(Face ID|Touch ID|Fingerprint or face|Fingerprint) is on for this phone\.$/, (m, w) => `${bio(w)}: włączone na tym telefonie.`],
    [/^This phone can’t use (.+) here\.$/, (m, w) => `Ten telefon nie obsługuje tu: ${bio(w)}.`],
    [/^On for this phone\. You can sign in with (.+)\.$/, (m, w) => `Włączone na tym telefonie. Możesz logować się przez ${bio(w)}.`],
    [/^You chose your own passcode on (.+)\.$/, (m, d) => `Własne hasło ustawione ${longDate(d)}.`],
    [/^Gabriel set your passcode on (.+)\.$/, (m, d) => `Gabriel ustawił Ci hasło ${longDate(d)}.`],
    [/^Set up (.+) · last used (.+)$/, (m, a, b) => `Dodano ${longDate(a)} · ostatnio ${longDate(b)}`],
    [/^Set up (.+)$/, (m, a) => `Dodano ${longDate(a)}`],
    [/^Times use your time zone \((.+)\)\.$/, (m, z) => `Godziny według Twojej strefy czasowej (${z}).`],
    [/^You’re offline\. Showing saved messages(?: from (Mon|Tue|Wed|Thu|Fri|Sat|Sun),? (.+?))?\. (?:(\d+) messages? will send when you’re back online\.|Anything you send will go when you’re back online\.)$/, (m, d, t, n) =>
      `Brak internetu. Zapisane wiadomości${t ? ` (${DAYS[d]}, ${t})` : ''}. ${n ? `Czeka na wysłanie: ${n}. Wyślemy, gdy wróci internet.` : 'To, co napiszesz, wyślemy, gdy wróci internet.'}`],
    [/^You’re offline\. Showing your chats as of (.+)$/, (m, t) => `Brak internetu. Czaty z ${t}`],
    [/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{1,2})(.*)$/, (m, d, mo, n, rest) => `${DAYS[d]}, ${n} ${MON[mo]}${rest}`],
    [/^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)$/, (m, d) => ({ Monday: 'Poniedziałek', Tuesday: 'Wtorek', Wednesday: 'Środa', Thursday: 'Czwartek', Friday: 'Piątek', Saturday: 'Sobota', Sunday: 'Niedziela' }[d])],
    [/^Updated (.+)$/, (m, t) => `Zaktualizowano ${longDate(t).replace(/^(January|February|March|April|May|June|July|August|September|October|November|December) (\d{1,2})$/, (x, mo, d) => `${d} ${MONTHS[mo]}`)}`],
    [/^· by (.+)$/, (m, n) => `· ${n}`],
    [/^Trip in (\d+) days$/, (m, n) => `Wyjazd za ${n} dni`],
    [/^Day (\d+) of (\d+)$/, (m, a, b) => `Dzień ${a} z ${b}`],
    [/^(\d+) of (\d+) (?:people have|person has) seen it$/, (m, a, b) => `Potwierdzenia: ${a} z ${b}`],
    [/^(\d+) photos?(?: · (\d+) videos?)?$/, (m, a, b) => plural(a, 'zdjęcie', 'zdjęcia', 'zdjęć') + (b ? ` · ${plural(b, 'film', 'filmy', 'filmów')}` : '')],
    [/^(\d+) videos?$/, (m, a) => plural(a, 'film', 'filmy', 'filmów')],
    [/^Getting (\d+) ready…$/, (m, n) => `Przygotowuję: ${n}…`],
    [/^(\d+) saved to your downloads\.$/, (m, n) => `Zapisano w pobranych plikach: ${n}.`],
    [/^(Photo|Video) from (.+)$/, (m, k, n) => `${k === 'Photo' ? 'Zdjęcie' : 'Film'}: ${n}`],
    [/^(Slideshow of|Save) ((?:poniedziałek|wtorek|środa|czwartek|piątek|sobota|niedziela).*)$/, (m, k, d) => `${k === 'Save' ? 'Zapisz' : 'Pokaz zdjęć'}: ${d}`]
  ];

  const norm = (s) => s.replace(/'/g, '’').replace(/\s+/g, ' ').trim();
  const DICT = new Map();
  Object.keys(D).forEach((k) => { DICT.set(norm(k), D[k]); });

  function tr(raw) {
    const key = norm(raw);
    if (!key || !/[A-Za-z]/.test(key)) return null;
    const hit = DICT.get(key);
    if (hit != null) return hit;
    for (const [re, fn] of P) {
      const m = key.match(re);
      if (m) return fn(...m);
    }
    return null;
  }

  // People's own words are never translated.
  const SKIP = '[data-bubble],.msg-text,.reply-quote,.pinned-text,.typing-bubble,textarea,[contenteditable],script,style,code,pre,[data-no-tr],.ch-trip-body';
  const ATTRS = ['placeholder', 'aria-label', 'title', 'alt'];
  const done = new WeakMap();   // text node -> the Polish we put there (so we don't redo our own work)

  function doText(node) {
    const v = node.nodeValue;
    if (!v || done.get(node) === v) return;
    const el = node.parentElement;
    if (!el || el.closest(SKIP)) return;
    const t = tr(v);
    if (t == null) return;
    const lead = v.match(/^\s*/)[0];
    const tail = v.match(/\s*$/)[0];
    const out = lead + t + tail;
    done.set(node, out);
    if (out !== v) node.nodeValue = out;
  }
  function doAttrs(el) {
    if (el.closest && el.closest('[data-no-tr]')) return;
    for (const a of ATTRS) {
      const v = el.getAttribute(a);
      if (!v) continue;
      const t = tr(v);
      if (t != null && t !== v) el.setAttribute(a, t);
    }
  }
  function walk(root) {
    if (root.nodeType === 3) { doText(root); return; }
    if (root.nodeType !== 1) return;
    if (root.closest && root.closest(SKIP)) return;
    doAttrs(root);
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
      acceptNode: (n) => (n.nodeType === 1 && n.matches(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT)
    });
    let n;
    while ((n = w.nextNode())) { if (n.nodeType === 3) doText(n); else doAttrs(n); }
  }

  document.documentElement.lang = 'pl';
  const obs = new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'characterData') doText(m.target);
      else if (m.type === 'attributes') { if (ATTRS.includes(m.attributeName)) doAttrs(m.target); }
      else m.addedNodes.forEach(walk);
    }
  });
  obs.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  // Titles, and anything drawn before we started watching.
  const fixTitle = () => { const t = tr(document.title.replace(/ · Chowaniec$/, '')); if (t) document.title = t + ' · Chowaniec'; };
  document.addEventListener('DOMContentLoaded', () => { if (document.body) walk(document.body); fixTitle(); });
  if (document.body) walk(document.body);

  // Dialogs the browser draws itself (confirm/alert) take a translated message too.
  const origConfirm = window.confirm.bind(window);
  const origAlert = window.alert.bind(window);
  window.confirm = (msg) => origConfirm(tr(String(msg)) || msg);
  window.alert = (msg) => origAlert(tr(String(msg)) || msg);

  window.ChowaniecI18n = { lang: 'pl', t: (s) => tr(s) || s };
})();
