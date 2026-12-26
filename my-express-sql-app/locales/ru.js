// Russian. The key is the English text exactly as it is in the code; {names} stand for values and must stay.
// Texts that scripts show in the browser are in public/js/ru.js. How it works: language.js.

/* ---------- Texts of the pages ---------- */

const texts = {
  Language: 'Язык',

  // Menu
  Dashboard: 'Панель управления',
  Trades: 'Сделки',
  Bot: 'Бот',
  Users: 'Пользователи',
  Security: 'Безопасность',
  Activity: 'Журнал действий',
  'Log out': 'Выйти',

  // Creating the admin account, logging in
  'Create admin account': 'Создать аккаунт администратора',
  'Create the admin account': 'Создание аккаунта администратора',
  'This page appears once. After this, new users are added by the admin.':
    'Эта страница появляется один раз. Затем новых пользователей добавляет администратор.',
  Username: 'Имя пользователя',
  Email: 'Эл. почта',
  Password: 'Пароль',
  'Repeat password': 'Повторите пароль',
  'at least 8 characters': 'не менее 8 символов',
  'Log in': 'Войти',
  'Username or email': 'Имя пользователя или эл. почта',
  'Need an account? Ask your administrator.': 'Нужен аккаунт? Обратитесь к администратору.',
  'Go to the dashboard': 'Перейти на панель управления',

  // Dashboard
  'Loading…': 'Загрузка…',
  'Manage bot': 'Управление ботом',
  Summary: 'Сводка',
  Balance: 'Баланс',
  'Total profit': 'Общая прибыль',
  'Profit today': 'Прибыль за сегодня',
  'Closed trades': 'По закрытым сделкам',
  'Win rate': 'Доля прибыльных',
  'Open profit': 'Прибыль по открытым',
  'Price chart': 'График цены',
  'Choose a chart': 'Выберите график',
  'Bot trades': 'Сделки бота',
  'Charts by': 'Графики:',
  'Start the bot to see its candles and trades here.': 'Запустите бота, чтобы увидеть здесь его свечи и сделки.',
  "The bot's candles, averages and trades. The trades are also in the tables below.":
    'Свечи, средние и сделки бота. Сделки есть и в таблицах ниже.',
  'Total profit over time': 'Общая прибыль по времени',
  'Open trades': 'Открытые сделки',
  'Recently closed': 'Недавно закрытые',
  'All trades': 'Все сделки',
  'Bot log': 'Журнал бота',

  // Trades
  '{n} {n|trade|trades}': '{n} {n|сделка|сделки|сделок}',
  'Download CSV': 'Скачать CSV',
  Type: 'Тип',
  All: 'Все',
  Status: 'Статус',
  'Open and closed': 'Открытые и закрытые',
  Open: 'Открыта',
  Closed: 'Закрыта',
  Filter: 'Показать',
  'No trades here yet. They appear when the bot opens its first trade.':
    'Сделок пока нет. Они появятся, когда бот откроет первую сделку.',
  Symbol: 'Инструмент',
  Side: 'Направление',
  'Opened by': 'Кто открыл',
  Quantity: 'Количество',
  Entry: 'Вход',
  Exit: 'Выход',
  Fee: 'Комиссия',
  Profit: 'Прибыль',
  Opened: 'Открыта',
  'Why it closed': 'Причина закрытия',
  Long: 'Лонг',
  Short: 'Шорт',
  Hand: 'Вручную',
  Newer: 'Новее',
  Older: 'Старее',
  'Page {page} of {pages}': 'Страница {page} из {pages}',
  Paper: 'Бумажная',
  'MT5 demo': 'Демо MT5',
  Live: 'Реальная',

  // Your account
  'Your account': 'Ваш аккаунт',
  Admin: 'Администратор',
  User: 'Пользователь',
  'Change password': 'Сменить пароль',
  "Administrators can see the password you set here. Use one you don't use anywhere else.":
    'Администраторы могут видеть пароль, который вы здесь зададите. Используйте пароль, которого у вас больше нигде нет.',
  'Current password': 'Текущий пароль',
  'New password': 'Новый пароль',
  'Repeat new password': 'Повторите новый пароль',

  // Users
  'Add user': 'Добавить пользователя',
  'Edit {name}': 'Изменить: {name}',
  Role: 'Роль',
  Created: 'Создан',
  '(you)': '(вы)',
  Show: 'Показать',
  'Show or hide the password of {name}': 'Показать или скрыть пароль пользователя {name}',
  'Not available': 'Недоступен',
  Edit: 'Изменить',
  Delete: 'Удалить',
  'Delete {name}': 'Удалить: {name}',
  'Delete {name}? This cannot be undone.': 'Удалить пользователя {name}? Это действие нельзя отменить.',
  '“Not available” passwords were set before viewing was added. Edit the user and set a new password to see it here.':
    '«Недоступен» означает, что пароль был задан до появления просмотра. Чтобы видеть его здесь, измените пользователя и задайте новый пароль.',
  'leave empty to keep the current one': 'оставьте пустым, чтобы не менять',
  'User: can view the dashboard and trades': 'Пользователь: может смотреть панель управления и сделки',
  'Admin: can also run the bot and manage users': 'Администратор: также управляет ботом и пользователями',
  'Save changes': 'Сохранить изменения',
  'Create user': 'Создать пользователя',
  Cancel: 'Отмена',

  // Security, activity
  'CAPTCHA on the login page': 'CAPTCHA на странице входа',
  On: 'Включена',
  Off: 'Выключена',
  'Everyone must tick “I’m not a robot” to log in.': 'Для входа каждый должен отметить «Я не робот».',
  'The CAPTCHA box is hidden and people log in with only their password. After 10 failed attempts, logging in is still blocked for 15 minutes.':
    'CAPTCHA скрыта, для входа нужен только пароль. После 10 неудачных попыток вход всё равно блокируется на 15 минут.',
  'Turn off CAPTCHA': 'Выключить CAPTCHA',
  'Turn on CAPTCHA': 'Включить CAPTCHA',
  'The latest 200 events. The download has all of them.': 'Последние 200 событий. В скачанном файле есть все.',
  Time: 'Время',
  'What happened': 'Что произошло',

  // Bot
  Stopped: 'Остановлен',
  Running: 'Работает',
  Stopping: 'Останавливается',
  'Stopped by an error': 'Остановлен из-за ошибки',
  'Stop bot': 'Остановить бота',
  'Stop and close trades': 'Остановить и закрыть сделки',
  'Start bot': 'Запустить бота',
  'Start the bot in LIVE mode? It may trade with real money.':
    'Запустить бота в РЕАЛЬНОМ режиме? Он может торговать настоящими деньгами.',
  '{n} {n|trade is|trades are} still open.': '{n} {n|сделка ещё открыта|сделки ещё открыты|сделок ещё открыто}.',
  'The stop loss and take profit keep working in MetaTrader 5. Start the bot to follow them again.':
    'Стоп-лосс и тейк-профит продолжают работать в MetaTrader 5. Запустите бота, чтобы снова следить за сделками.',
  'Start the bot to follow them again. It then also finds a stop loss or take profit that was reached in the meantime.':
    'Запустите бота, чтобы снова следить за сделками. Он обнаружит и стоп-лосс или тейк-профит, достигнутый за это время.',
  Settings: 'Настройки',
  'Stop the bot to change its settings.': 'Чтобы изменить настройки, остановите бота.',
  'Trading type': 'Тип торговли',
  'Paper (practice money)': 'Бумажная (учебные деньги)',
  'MetaTrader 5 demo': 'MetaTrader 5 демо',
  'Live (real money)': 'Реальная (настоящие деньги)',
  'such as BTC/USDT': 'например, BTC/USDT',
  'such as EURUSD': 'например, EURUSD',
  Timeframe: 'Таймфрейм',
  Currency: 'Валюта',
  'Order size': 'Размер ордера',
  'in currency': 'в валюте',
  'in lots': 'в лотах',
  'Max open trades': 'Макс. открытых сделок',
  'Stop loss': 'Стоп-лосс',
  'Take profit': 'Тейк-профит',
  '%, 0 for none': '%, 0 — без него',
  'Save settings': 'Сохранить настройки',

  // Bot page: Telegram
  'Open, close and follow trades from your phone.': 'Открывайте, закрывайте и отслеживайте сделки с телефона.',
  'Open, close and follow trades from your phone, and get a message when one opens or closes.':
    'Открывайте, закрывайте и отслеживайте сделки с телефона и получайте сообщение, когда сделка открывается или закрывается.',
  'In Telegram, open <strong>@BotFather</strong>, send <code>/newbot</code> and answer its questions. It gives you a token.':
    'В Telegram откройте <strong>@BotFather</strong>, отправьте <code>/newbot</code> и ответьте на вопросы. Вы получите токен.',
  'Put the token into the file <code>.env</code> in the project folder, as a new line: <code>TELEGRAM_BOT_TOKEN=…</code>':
    'Добавьте токен в файл <code>.env</code> в папке проекта новой строкой: <code>TELEGRAM_BOT_TOKEN=…</code>',
  'Stop TITAN and start it again. Then you can connect your phone here.':
    'Остановите TITAN и запустите снова. После этого здесь можно подключить телефон.',
  'Keep the token private. Whoever has it controls that Telegram bot.':
    'Никому не показывайте токен: тот, у кого он есть, управляет этим Telegram-ботом.',
  'Connecting to Telegram…': 'Подключение к Telegram…',
  'Open in Telegram': 'Открыть в Telegram',
  '<strong>Scan this with the camera of your phone</strong>, open the link and press START in Telegram.':
    '<strong>Отсканируйте код камерой телефона</strong>, откройте ссылку и нажмите START (СТАРТ) в Telegram.',
  'Or open <a href="https://t.me/{name}" rel="noopener noreferrer" target="_blank">@{name}</a> in Telegram, press START and send it this code: <strong class="code">{code}</strong>':
    'Или откройте <a href="https://t.me/{name}" rel="noopener noreferrer" target="_blank">@{name}</a> в Telegram, нажмите START (СТАРТ) и отправьте этот код: <strong class="code">{code}</strong>',
  'Works once, until <time datetime="{until}">{until}</time>. Show it to nobody: whoever uses it can trade with this bot.':
    'Действует один раз, до <time datetime="{until}">{until}</time>. Никому его не показывайте: тот, кто им воспользуется, сможет торговать через этого бота.',
  'Connect another phone': 'Подключить ещё один телефон',
  'Connect Telegram': 'Подключить Telegram',
  'connected by {user},': 'подключил(а) {user},',
  'Disconnect {name}?': 'Отключить {name}?',
  Disconnect: 'Отключить',
  'It works while this computer is on and TITAN is running.': 'Работает, пока этот компьютер включён и TITAN запущен.',

  // Bot page: log, automatic trading, MetaTrader
  'Nothing logged yet. Press Start bot.': 'Записей пока нет. Нажмите «Запустить бота».',
  'Automatic trading is on': 'Автоматическая торговля включена',
  'Automatic trading is off': 'Автоматическая торговля выключена',
  'Turn it on': 'Включить',
  'Turn it off': 'Выключить',
  'The bot opens nothing by itself now. It only carries out orders from Telegram and watches the open trades.':
    'Сейчас бот сам ничего не открывает. Он только выполняет приказы из Telegram и следит за открытыми сделками.',
  'When you start the bot, it opens nothing by itself. It only carries out orders from Telegram and watches the open trades.':
    'После запуска бот сам ничего не будет открывать. Он только выполняет приказы из Telegram и следит за открытыми сделками.',
  'It follows the trend, using two moving averages of the price (EMA 9 and EMA 21). When the faster one crosses above the slower one it opens a long trade, when it crosses below, a short trade. A trade closes at its stop loss, at its take profit, or when the trend turns.':
    'Бот следует за трендом по двум скользящим средним цены (EMA 9 и EMA 21). Когда быстрая средняя пересекает медленную снизу вверх, он открывает лонг, а когда сверху вниз — шорт. Сделка закрывается по стоп-лоссу, по тейк-профиту или при развороте тренда.',
  '<strong>This rule is for practice, not for profit.</strong> Replayed on the prices of 2026, with the default settings, it lost money after fees on BTC/USDT, ETH/USDT and EUR/USDT.':
    '<strong>Это правило для практики, а не для заработка.</strong> При проверке на ценах 2026 года с настройками по умолчанию оно с учётом комиссий принесло убыток на BTC/USDT, ETH/USDT и EUR/USDT.',
  'It trades each trend once, so on 1h it often waits a day for the next trade. Try 1m to see it at work. It never closes a trade that was opened by hand. The bot does not start by itself after the app was restarted.':
    'На каждом тренде бот торгует один раз, поэтому на 1h он часто ждёт следующую сделку целый день. Чтобы увидеть его в работе, попробуйте 1m. Сделки, открытые вручную, он никогда не закрывает сам. После перезапуска приложения бот не запускается автоматически.',
  'Connect a MetaTrader 5 demo account': 'Подключение демо-счёта MetaTrader 5',
  'Install <a href="https://download.mql5.com/cdn/web/metaquotes.software.corp/mt5/mt5setup.exe" rel="noopener noreferrer">MetaTrader 5</a> on this computer and open a demo account in it: File, then Open an Account.':
    'Установите <a href="https://download.mql5.com/cdn/web/metaquotes.software.corp/mt5/mt5setup.exe" rel="noopener noreferrer">MetaTrader 5</a> на этот компьютер и откройте в нём демо-счёт: «Файл», затем «Открыть счёт».',
  'Click <strong>Algo Trading</strong> in its toolbar, so that it turns green.':
    'Нажмите <strong>«Алготрейдинг»</strong> (Algo Trading) на панели инструментов, чтобы кнопка стала зелёной.',
  'The connection is set up. There is nothing to do for this step.': 'Соединение настроено. На этом шаге ничего делать не нужно.',
  'In the project folder, run <code>npm run mt5:setup</code> once.': 'В папке проекта один раз выполните <code>npm run mt5:setup</code>.',
  'Here, choose “MetaTrader 5 demo” and a symbol from its Market Watch window, save, then start the bot.':
    'Здесь выберите «MetaTrader 5 демо» и инструмент из окна «Обзор рынка», сохраните настройки и запустите бота.',
  'Most markets are closed at weekends and on holidays. The bot then waits. To try it on such a day, choose BTCUSD, if your broker has it.':
    'В выходные и праздники большинство рынков закрыто, и бот ждёт. Чтобы попробовать его в такой день, выберите BTCUSD, если он есть у вашего брокера.',
  'The bot uses the account MetaTrader is logged in to, so no password is needed here. It refuses accounts with real money, and leaves trades you open in MetaTrader yourself alone.':
    'Бот использует счёт, на который выполнен вход в MetaTrader, поэтому пароль здесь не нужен. Счета с реальными деньгами он не принимает, а сделки, которые вы сами открыли в MetaTrader, не трогает.',
};

/* ---------- Messages ----------
   Errors, the bot log and the activity log. The app writes these in English, and language.js recognizes them. Where two
   could fit, the first one counts. {user} is one word; error, why, side, trend, mode, role and action are translated too. */

const messages = {
  // Words inside messages
  long: 'лонг',
  short: 'шорт',
  up: 'восходящий',
  down: 'нисходящий',
  admin: 'администратор',
  user: 'пользователь',
  'by hand': 'вручную',

  // Pages without anything else
  'Page not found': 'Страница не найдена',
  'This page does not exist.': 'Такой страницы нет.',
  'Something went wrong': 'Что-то пошло не так',
  'The error was written to the server console.': 'Ошибка записана в консоль сервера.',
  'Admins only': 'Только для администраторов',
  'Your account cannot open this page.': 'Ваш аккаунт не может открыть эту страницу.',
  'User not found': 'Пользователь не найден',
  'This user does not exist.': 'Такого пользователя нет.',
  'Not possible': 'Невозможно',
  'You cannot delete your own account.': 'Нельзя удалить собственный аккаунт.',
  'Setup is not finished': 'Настройка не завершена',
  'Open this site on the computer it runs on to create the admin account.':
    'Чтобы создать аккаунт администратора, откройте этот сайт на компьютере, где он запущен.',

  // Forms
  'The passwords do not match.': 'Пароли не совпадают.',
  'The new passwords do not match.': 'Новые пароли не совпадают.',
  'Current password is wrong.': 'Текущий пароль неверен.',
  'Password changed. Other devices have been logged out.': 'Пароль изменён. На других устройствах выполнен выход.',
  'Password changed. Other devices have been logged out, and Telegram is disconnected. Connect it again on the Bot page.':
    'Пароль изменён. На других устройствах выполнен выход, Telegram отключён. Подключите его снова на странице «Бот».',
  'Too many failed attempts. Try again in 15 minutes.': 'Слишком много неудачных попыток. Попробуйте через 15 минут.',
  'Could not reach the CAPTCHA service. Try again.': 'Нет связи с сервисом CAPTCHA. Попробуйте ещё раз.',
  'Please complete the CAPTCHA.': 'Пройдите проверку CAPTCHA.',
  'Wrong username or password.': 'Неверное имя пользователя или пароль.',
  'That username or email is already used.': 'Это имя пользователя или адрес эл. почты уже используется.',
  'Username must be 3 to 30 characters: letters, numbers, dots, dashes or underscores.':
    'Имя пользователя: от 3 до 30 символов, только латинские буквы, цифры, точки, дефисы и подчёркивания.',
  'Enter a valid email address.': 'Введите правильный адрес эл. почты.',
  'Password must be at least 8 characters.': 'Пароль должен содержать не менее 8 символов.',
  'Password is too long (72 characters at most).': 'Пароль слишком длинный (не более 72 байт: русская буква занимает два).',
  'CAPTCHA_ENABLED=false in the .env file keeps it off. Remove that line and restart the app to use this button.':
    'CAPTCHA выключена строкой CAPTCHA_ENABLED=false в файле .env. Чтобы пользоваться этой кнопкой, удалите строку и перезапустите приложение.',
  'The reCAPTCHA keys are missing from the .env file.': 'В файле .env нет ключей reCAPTCHA.',
  'Settings saved.': 'Настройки сохранены.',
  'The bot is already running.': 'Бот уже запущен.',
  'Stop the bot before changing its settings.': 'Остановите бота, прежде чем менять настройки.',
  'Choose a trading type.': 'Выберите тип торговли.',
  'Enter a symbol such as BTC/USDT, or EURUSD for MetaTrader 5.': 'Введите инструмент, например BTC/USDT или EURUSD для MetaTrader 5.',
  'Enter a symbol such as BTC/USDT.': 'Введите инструмент, например BTC/USDT.',
  'Choose a timeframe.': 'Выберите таймфрейм.',
  'Enter a currency such as USDT.': 'Введите валюту, например USDT.',
  'Order size must be above 0.': 'Размер ордера должен быть больше 0.',
  'Order size must be above 0 lots, for example 0.01.': 'Размер ордера должен быть больше 0 лотов, например 0.01.',
  'Stop loss must be from 0 to 100%.': 'Стоп-лосс должен быть от 0 до 100%.',
  'Take profit must be from 0 to 10,000%.': 'Тейк-профит должен быть от 0 до 10 000%.',
  'Max open trades must be a whole number from 1 to 1000.': 'Макс. открытых сделок: целое число от 1 до 1000.',

  // Activity log. "Failed login" comes first, because it contains what a stranger typed.
  'Someone tried to log in as: {login}': 'Попытка входа под именем: {login}',
  'Failed login': 'Неудачный вход',
  Login: 'Вход',
  Setup: 'Первая настройка',
  'Admin account created: {user}': 'Создан аккаунт администратора: {user}',
  '{user} logged in': '{user}: вход выполнен',
  '{user} changed their password': '{user}: собственный пароль изменён',
  '{user} created {name} ({role})': '{user}: создан пользователь {name} ({role})',
  '{user} edited {name} ({role}) and set a new password': '{user}: изменён пользователь {name} ({role}), задан новый пароль',
  '{user} edited {name} ({role})': '{user}: изменён пользователь {name} ({role})',
  '{user} viewed the password of {name}': '{user}: просмотрен пароль пользователя {name}',
  '{user} deleted {name}': '{user}: удалён пользователь {name}',
  '{user} turned the login CAPTCHA on': '{user}: CAPTCHA при входе включена',
  '{user} turned the login CAPTCHA off': '{user}: CAPTCHA при входе выключена',
  '{user} started the bot ({mode})': '{user}: бот запущен ({mode})',
  '{user} stopped the bot and told it to close its trades': '{user}: бот остановлен с закрытием сделок',
  '{user} stopped the bot': '{user}: бот остановлен',
  '{user} turned automatic trading on': '{user}: автоматическая торговля включена',
  '{user} turned automatic trading off': '{user}: автоматическая торговля выключена',
  '{user} changed the bot settings ({mode}, {symbol})': '{user}: настройки бота изменены ({mode}, {symbol})',
  '{user} changed the bot settings ({why}: {value})': '{user}: настройки бота изменены ({why}: {value})',
  Candles: 'Свечи',
  '{user} connected the Telegram account {name}': '{user}: подключён аккаунт Telegram {name}',
  '{user} disconnected the Telegram account {name}': '{user}: отключён аккаунт Telegram {name}',
  '{user} started trading ({mode}, automatic)': '{user}: торговля запущена ({mode}, автоматически)',
  '{user} started trading ({mode}, only by hand)': '{user}: торговля запущена ({mode}, только вручную)',
  '{user} stopped trading and told it to close its trades': '{user}: торговля остановлена с закрытием сделок',
  '{user} stopped trading': '{user}: торговля остановлена',
  '{user} closed trade {id} ({name})': '{user}: закрыта сделка {id} ({name})',
  '{user} tried to close trade {id} ({name})': '{user}: попытка закрыть сделку {id} ({name})',
  '{user} closed {closed} of {all} trades': '{user}: закрыто сделок: {closed} из {all}',
  '{user} changed the stop loss of trade {id} ({name})': '{user}: изменён стоп-лосс сделки {id} ({name})',
  '{user} changed the take profit of trade {id} ({name})': '{user}: изменён тейк-профит сделки {id} ({name})',
  '{user} opened a trade ({name})': '{user}: открыта сделка ({name})',

  // Why a trade closed
  'Trend changed': 'Смена тренда',
  'Closed by hand': 'Закрыта вручную',
  'Closed in MetaTrader': 'Закрыта в MetaTrader',
  'Closed by the broker: not enough money': 'Закрыта брокером: недостаточно средств',

  // Bot log and errors: starting and stopping
  'Bot started ({mode}, {symbol}, {timeframe})': 'Бот запущен ({mode}, {symbol}, {timeframe})',
  'Bot stopped': 'Бот остановлен',
  'Bot stopped because of an error: {error}': 'Бот остановлен из-за ошибки: {error}',
  'Error while stopping: {error}': 'Ошибка при остановке: {error}',
  'The bot is still finishing its last step. It cannot be started again until that is done.':
    'Бот ещё завершает последний шаг. До этого его нельзя запустить снова.',
  'Working again': 'Снова работает',
  'There is no bot yet. Paste your bot code into bot/bot.js, then press Start again.':
    'Бота пока нет. Вставьте код бота в bot/bot.js и снова нажмите «Запустить».',
  'bot/bot.js must export a start(ctx) function.': 'bot/bot.js должен экспортировать функцию start(ctx).',
  'This bot trades practice money only. Choose Paper or MetaTrader 5 demo as the trading type.':
    'Этот бот торгует только учебными деньгами. Выберите тип торговли «Бумажная» или «MetaTrader 5 демо».',
  paper: 'бумажная', // older entries
  demo: 'демо',
  live: 'реальная',

  // What the bot is doing
  Connecting: 'Подключение',
  'Automatic trading is off. Only orders given by hand are carried out':
    'Автоматическая торговля выключена. Выполняются только приказы, отданные вручную',
  'Waiting for the trend to change': 'Ожидание смены тренда',
  'Waiting for more price history of {symbol}': 'Недостаточно истории цен {symbol}, ожидание',
  'The trend is {trend}, but the {side} trade could not be closed yet': 'Тренд {trend}, но сделку ({side}) пока не удалось закрыть',
  'The trend is {trend}. Holding a {side} trade in {symbol}': 'Тренд {trend}. Удерживается сделка {symbol} ({side})',
  'The trend is {trend} and was already traded. Waiting for it to change': 'Тренд {trend}, сделка по нему уже была. Ожидание смены тренда',
  'The trend is {trend}, but the limit of {max} open trade(s) is reached': 'Тренд {trend}, но достигнут лимит открытых сделок: {max}',
  'The trend is {trend}. Opened a {side} trade in {symbol}': 'Тренд {trend}. Открыта сделка {symbol} ({side})',
  'The trend is {trend}, but the trade was refused. Trying again every minute': 'Тренд {trend}, но сделка отклонена. Попытка повторяется каждую минуту',
  'No new prices of {symbol} are coming in right now. The market may be closed': 'Новые цены {symbol} сейчас не поступают. Возможно, рынок закрыт',
  'Waiting for MetaTrader 5 to load the prices of {symbol}': 'Ожидание загрузки цен {symbol} в MetaTrader 5',

  // Trades
  'Opened {side} {symbol}: {quantity} at {price} (by hand)': 'Открыта сделка {symbol} ({side}): {quantity} по {price}, вручную',
  'Opened {side} {symbol}: {quantity} at {price}': 'Открыта сделка {symbol} ({side}): {quantity} по {price}',
  'Closed {side} {symbol} at {price}: {profit} ({why})': 'Закрыта сделка {symbol} ({side}) по {price}: {profit} ({why})',
  'Closed {side} {symbol} at {price}: {profit}': 'Закрыта сделка {symbol} ({side}) по {price}: {profit}',
  'Could not follow {symbol}: {error}': 'Не удалось проследить за {symbol}: {error}',
  'Could not close {symbol}: {error}': 'Не удалось закрыть {symbol}: {error}',
  'Could not open {symbol}: {error}': 'Не удалось открыть {symbol}: {error}',
  'the order did not go through, or only in part': 'ордер не исполнен или исполнен частично',
  'The trade in {symbol} is still open: the order to close it did not go through, or only in part. You can try again.':
    'Сделка {symbol} ещё открыта: ордер на закрытие не исполнен или исполнен частично. Можно попробовать ещё раз.',
  'The order in {symbol} did not become an open trade, so it seems it did not go through. Look in MetaTrader before you try again.':
    'Ордер по {symbol} не стал открытой сделкой: похоже, он не исполнен. Прежде чем повторить, проверьте в MetaTrader.',
  'Trade {id} does not exist': 'Сделка {id} не существует',
  'Trade {id} is already closed': 'Сделка {id} уже закрыта',
  'This trade has already ended.': 'Эта сделка уже завершена.',

  // Paper trading
  'Paper trading {symbol} at live Binance prices. Balance: {balance}': 'Бумажная торговля {symbol} по текущим ценам Binance. Баланс: {balance}',
  'The clock of this computer is {n} minutes wrong. Correct it, or times on this site will be wrong too.':
    'Часы этого компьютера расходятся с точным временем на {n} мин. Исправьте их, иначе время на сайте тоже будет неверным.',
  'Cannot reach Binance for prices ({reason})': 'Нет связи с Binance для получения цен ({reason})',
  'Binance has no prices for {symbol}. Paper trading needs a Binance pair such as BTC/USDT, ETH/USDT or EUR/USDT.':
    'На Binance нет цен для {symbol}. Для бумажной торговли нужна пара Binance, например BTC/USDT, ETH/USDT или EUR/USDT.',
  'Binance answered with error {code}': 'Binance ответил ошибкой {code}',
  '{symbol} is not traded on Binance any more. Choose another symbol.': '{symbol} больше не торгуется на Binance. Выберите другой инструмент.',
  '{pair} is traded in {paid}, but this account is in {currency}. Choose {other}, or change the currency in the settings.':
    '{pair} торгуется в {paid}, а этот счёт в {currency}. Выберите {other} или измените валюту в настройках.',
  'Binance has prices for {symbol} again. This trade is watched again.': 'На Binance снова есть цены для {symbol}. За этой сделкой снова ведётся наблюдение.',
  'Binance has no prices for {symbol} right now, so nobody can watch this trade. Its stop loss does not work.':
    'На Binance сейчас нет цен для {symbol}, поэтому следить за этой сделкой невозможно. Её стоп-лосс не работает.',
  'The order of {size} is more than the free balance of {free}': 'Ордер на {size} больше свободного баланса {free}',

  // MetaTrader 5
  'The MetaTrader 5 connection is not set up yet. Run "npm run mt5:setup" in the project folder once, then start the bot again.':
    'Соединение с MetaTrader 5 ещё не настроено. Один раз выполните «npm run mt5:setup» в папке проекта и снова запустите бота.',
  'The MetaTrader connection has ended': 'Соединение с MetaTrader завершено',
  'MetaTrader 5 did not answer in time': 'MetaTrader 5 не ответил вовремя',
  'The MetaTrader connection could not start ({reason})': 'Не удалось запустить соединение с MetaTrader ({reason})',
  'The MetaTrader connection stopped unexpectedly': 'Соединение с MetaTrader неожиданно прервалось',
  'The bot was stopped': 'Бот был остановлен',
  'Trading was stopped': 'Торговля остановлена',
  'Connecting to MetaTrader 5...': 'Подключение к MetaTrader 5...',
  'This is another account than last time. The {n} open trade(s) of that one are not followed here.':
    'Это не тот счёт, что в прошлый раз. Открытые сделки прежнего счёта ({n}) здесь не отслеживаются.',
  'Connected to demo account {login} at {server}. Trading {lots} lots of {symbol}. Balance: {balance}':
    'Подключён демо-счёт {login} на {server}. Торговля {symbol}, лотов: {lots}. Баланс: {balance}',
  'MetaTrader 5 shows neither trade {id} nor its result. It stays open here until the result arrives.':
    'MetaTrader 5 не показывает ни сделку {id}, ни её результат. Здесь она остаётся открытой, пока результат не поступит.',
  'Algo Trading is off in MetaTrader 5. Click the Algo Trading button in its toolbar.':
    'В MetaTrader 5 выключен алготрейдинг. Нажмите кнопку «Алготрейдинг» (Algo Trading) на панели инструментов.',
  'The broker does not allow automatic trading on this account.': 'Брокер не разрешает автоматическую торговлю на этом счёте.',
  'The market for this symbol is closed right now.': 'Рынок для этого инструмента сейчас закрыт.',
  'The demo account does not have enough free money for this trade.': 'На демо-счёте недостаточно свободных средств для этой сделки.',
  'The stop loss or take profit is too close to the price for this symbol. Choose one that is further away.':
    'Стоп-лосс или тейк-профит слишком близко к цене для этого инструмента. Задайте его дальше от цены.',
  'Lost contact with MetaTrader 5 ({reason}). Is it still open?': 'Потеряна связь с MetaTrader 5 ({reason}). Он ещё открыт?',
  'MetaTrader 5 could not {action}: {reason}': 'MetaTrader 5 не удалось {action}: {reason}',
  'read the account': 'прочитать данные счёта',
  'read the trade history': 'прочитать историю сделок',
  'read the open trades': 'прочитать открытые сделки',
  'send the order': 'отправить ордер',
  'read the price of {symbol}': 'прочитать цену {symbol}',
  'read the prices of {symbol}': 'прочитать цены {symbol}',
  'open {symbol}': 'открыть {symbol}',
  'MetaTrader 5 is logged in to an account that is not a demo account. This bot only trades on demo accounts.':
    'В MetaTrader 5 выполнен вход на счёт, который не является демо-счётом. Этот бот торгует только на демо-счетах.',
  'MetaTrader 5 was switched to another account. Log in to {login} again, or stop and start the bot.':
    'MetaTrader 5 переключён на другой счёт. Снова войдите на {login} или перезапустите бота.',
  'MetaTrader 5 has no price for {symbol} yet.': 'В MetaTrader 5 пока нет цены для {symbol}.',
  'This MetaTrader 5 account has no symbol {symbol}. Enter one from its Market Watch window, for example: {names}.':
    'На этом счёте MetaTrader 5 нет инструмента {symbol}. Введите инструмент из окна «Обзор рынка», например: {names}.',
  'The broker does not allow normal trading in {symbol}. Choose another symbol.':
    'Брокер не разрешает обычную торговлю {symbol}. Выберите другой инструмент.',
  '{symbol} is traded in lots of {least} to {most}, in steps of {step}. Choose another number of lots.':
    '{symbol} торгуется лотами от {least} до {most} с шагом {step}. Выберите другое количество лотов.',
  'MetaTrader 5 is not installed on this computer. Install it and log in to a demo account (see the README).':
    'MetaTrader 5 не установлен на этом компьютере. Установите его и войдите на демо-счёт (см. README).',
  'MetaTrader 5 did not answer ({reason}). Open it, log in to your demo account, then start the bot again.':
    'MetaTrader 5 не ответил ({reason}). Откройте его, войдите на демо-счёт и снова запустите бота.',
  'MetaTrader 5 is open but not connected to an account. Log in to your demo account there, then start the bot again.':
    'MetaTrader 5 открыт, но не подключён к счёту. Войдите в нём на демо-счёт и снова запустите бота.',
  'MetaTrader 5 blocks this bot. Open Tools > Options > Expert Advisors and untick "Disable automatic trading via external Python API".':
    'MetaTrader 5 блокирует этого бота. Откройте «Сервис» > «Настройки» > «Советники» и снимите флажок запрета автоматической торговли через внешний Python API.',
  'This account may not place trades. Log in with its trading password, not the read-only (investor) password.':
    'С этого счёта нельзя торговать. Войдите с торговым паролем, а не с паролем инвестора (только для просмотра).',
  'MetaTrader 5 has no connection to the broker right now.': 'У MetaTrader 5 сейчас нет связи с брокером.',
  'The broker did not confirm the order ({reason}). The bot will check whether it went through.':
    'Брокер не подтвердил ордер ({reason}). Бот проверит, исполнен ли он.',
  'The broker refused the order: {reason}': 'Брокер отклонил ордер: {reason}',
  'No new prices of {symbol} are coming in right now, so nothing was done. The market may be closed.':
    'Новые цены {symbol} сейчас не поступают, поэтому ничего не сделано. Возможно, рынок закрыт.',
  'This type of account holds one trade per symbol, and there already is a trade in {symbol}.':
    'На счёте этого типа может быть одна сделка на инструмент, а сделка по {symbol} уже есть.',
  'Unexpected problem in the MetaTrader connection: {reason}': 'Неожиданная ошибка в соединении с MetaTrader: {reason}',

  // Why Telegram does not work
  'Telegram does not accept the token in the .env file. Copy it again from @BotFather, then start TITAN again.':
    'Telegram не принимает токен из файла .env. Скопируйте его снова из @BotFather и перезапустите TITAN.',
  'The token in the .env file is not complete. Copy it again from @BotFather, then start TITAN again.':
    'Токен в файле .env неполный. Скопируйте его снова из @BotFather и перезапустите TITAN.',
  'Another program uses this Telegram bot, maybe a second TITAN. Close that one. If you know of none, somebody else has your token: send /revoke to @BotFather and put the new token into the .env file.':
    'Этого Telegram-бота использует другая программа, возможно, второй TITAN. Закройте её. Если вы о такой не знаете, ваш токен есть у кого-то ещё: отправьте /revoke в @BotFather и впишите новый токен в файл .env.',
  'Telegram cannot be reached ({reason})': 'Нет связи с Telegram ({reason})',
  'Telegram refused {method}: {reason}': 'Telegram отклонил {method}: {reason}',
};

module.exports = { texts, messages };
