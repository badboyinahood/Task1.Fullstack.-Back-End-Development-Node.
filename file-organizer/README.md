## Запуск

```bash
cd file-organizer
npm install
node file-organizer.js --help
```

Також команди можна запускати через npm, наприклад:

```bash
npm run scan -- ~/Downloads 
```

## Команди

### Scan

Рекурсивно аналізує файли й показує їхню кількість, сумарний розмір,
розподіл за розширенням і віком, три найбільші та найстаріший файл.

```bash
node file-organizer.js scan ~/Downloads
```

### Duplicates

Знаходить файли з однаковим SHA-256 хешем. Вміст читається потоково, тому
команда безпечно працює з великими файлами. Файли спершу групуються за
розміром, щоб не хешувати ті, які точно не можуть бути дублікатами.

```bash
node file-organizer.js duplicates ~/Downloads
```

### Organize

Копіює файли до `Documents`, `Images`, `Archives`, `Code`, `Videos` або
`Other`. Оригінали не змінюються. Великі файли (від 10 MB) копіюються через
streams. При конфлікті імен створюються `file(1).pdf`, `file(2).pdf` тощо.

```bash
node file-organizer.js organize ~/Downloads --output ~/Organized
```

З міркувань безпеки цільова директорія не може розташовуватися всередині
вихідної: це унеможливлює повторне копіювання вже організованих файлів.

### Cleanup

Без `--confirm` команда працює лише в режимі попереднього перегляду:

```bash
node file-organizer.js cleanup ~/Downloads --older-than 90
```

Після перевірки списку можна виконати фактичне видалення:

```bash
node file-organizer.js cleanup ~/Downloads --older-than 90 --confirm
```

`--older-than` приймає невід'ємне число днів. Видаляються лише файли, а не
директорії.

## Структура проєкту

```text
file-organizer/
├── file-organizer.js     
├── lib/
│   ├── scanner.js          
│   ├── duplicates.js      
│   ├── organizer.js        
│   ├── cleanup.js          
│   └── utils.js            
├── package.json
└── README.md
```

Кожна команда реалізована окремим класом на основі `EventEmitter`.
Бізнес-логіка генерує події, а точка входу відповідає за прогрес і звіти.
Помилки файлової системи перехоплюються та показуються зрозумілими
повідомленнями для `ENOENT`, `EACCES`, `EPERM`, `ENOTDIR` та інших випадків.
