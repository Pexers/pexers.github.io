// Extras on top of the static site. Everything still works without this file.
//
// 1. Sidebar (desktop): drag its right edge to resize (limits: aria-valuemin/max on .resizer),
//    double-click the edge to reset, and drag it all the way left, press Ctrl+B or click "hide" to hide it.
// 2. Terminal: press ` (or click >_ or the blinking cursor) to open pexsh, a tiny shell over the site's
//    files (/fs.json). Type `help`. Like on any UNIX box, some files are hidden: see HIDDEN below.
//
// Preferences live in localStorage. An open terminal follows you across pages through sessionStorage.

const root = document.documentElement;
const mobile = matchMedia('(max-width: 768px)'); // keep in sync with $mobile in _sass/_tokens.scss
const fsUrl = document.currentScript.dataset.fs;

function store(area, key, value) {
    try {
        const storage = window[area];
        if (value === undefined) return storage.getItem(key);
        if (value === null) storage.removeItem(key);
        else storage.setItem(key, value);
    } catch {
        return null; // storage blocked: settings just aren't remembered
    }
}
const local = (key, value) => store('localStorage', key, value);
const session = (key, value) => store('sessionStorage', key, value);

/* 1. Sidebar */

const sidebar = document.getElementById('sidebar');
const topbar = document.querySelector('.topbar');
const resizer = document.querySelector('.resizer');
const minWidth = Number(resizer.getAttribute('aria-valuemin'));
const maxWidth = Number(resizer.getAttribute('aria-valuemax'));
const sidebarWidth = () => parseFloat(getComputedStyle(root).getPropertyValue('--sidebar-width'));
const sidebarShown = () => (mobile.matches ? sidebar.matches(':popover-open') : !root.classList.contains('sidebar-hidden'));

// `null` goes back to the default width in _sass/_tokens.scss
function setSidebarWidth(px) {
    if (px === null) root.style.removeProperty('--sidebar-width');
    else root.style.setProperty('--sidebar-width', `${Math.round(Math.min(maxWidth, Math.max(minWidth, px)))}px`);
    local('sidebarWidth', px === null ? null : sidebarWidth());
    resizer.setAttribute('aria-valuenow', sidebarWidth());
}

function showSidebar(show = !sidebarShown()) {
    if (mobile.matches) return sidebar.togglePopover(show);
    const active = document.activeElement;
    const focusLost = show ? topbar.contains(active) : sidebar.contains(active) || active === resizer;
    root.classList.toggle('sidebar-hidden', !show);
    local('sidebarHidden', show ? null : '1');
    if (focusLost) (show ? sidebar.querySelector('[aria-current], .nav-link') : topbar.querySelector('button')).focus();
}

resizer.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    const saved = local('sidebarWidth');
    const hideBelow = minWidth / 2;
    let x = event.clientX;
    const move = (e) => {
        x = e.clientX;
        setSidebarWidth(x);
        root.classList.toggle('sidebar-will-hide', x < hideBelow);
    };
    resizer.setPointerCapture(event.pointerId);
    root.classList.add('is-resizing');
    resizer.addEventListener('pointermove', move);
    resizer.addEventListener('lostpointercapture', () => {
        resizer.removeEventListener('pointermove', move);
        root.classList.remove('is-resizing', 'sidebar-will-hide');
        if (x < hideBelow) {
            setSidebarWidth(saved === null ? null : Number(saved)); // it comes back at its old width
            showSidebar(false);
        }
    }, { once: true });
});

resizer.addEventListener('keydown', (event) => {
    const step = event.shiftKey ? 50 : 10;
    const widths = { ArrowLeft: sidebarWidth() - step, ArrowRight: sidebarWidth() + step, Home: minWidth, End: maxWidth };
    if (event.key in widths) setSidebarWidth(widths[event.key]);
    else if (event.key === 'Enter') showSidebar(false);
    else return;
    event.preventDefault();
});

resizer.addEventListener('dblclick', () => setSidebarWidth(null));
resizer.setAttribute('aria-valuenow', sidebarWidth());

document.addEventListener('click', (event) => {
    const action = event.target.closest('[data-action]')?.dataset.action;
    if (action === 'terminal') openTerminal();
    if (action === 'close-terminal') terminal.close();
    if (action === 'sidebar' && !mobile.matches) {
        event.preventDefault(); // on desktop the menu button un-hides the sidebar instead of opening the popover
        showSidebar();
    }
});

document.addEventListener('keydown', (event) => {
    if (event.target.closest('input, textarea, select, [contenteditable]')) return;
    const modifier = event.ctrlKey || event.metaKey;
    if (modifier && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'b') showSidebar();
    else if (!modifier && !event.altKey && (event.code === 'Backquote' || event.key === '`')) openTerminal();
    else return;
    event.preventDefault();
});

/* 2. Terminal */

const terminal = document.getElementById('terminal');
const screen = terminal.querySelector('.terminal-screen');
const output = terminal.querySelector('.terminal-output');
const form = terminal.querySelector('form');
const input = terminal.querySelector('input');
const promptLabel = terminal.querySelector('.terminal-prompt');
const title = terminal.querySelector('.terminal-title');
const pagePath = topbar.querySelector('.topbar-path').textContent.trim();

// Files that only exist in the terminal. `ls -a` shows them.
const HIDDEN = {
    '.bashrc': {
        text: `# ~/.bashrc
export EDITOR=vim          # I can exit it. Mostly.
export PS1='\\u@github:\\w\\$ '
alias ll='ls -l'
alias please='sudo'

# All work and no play... Not everything is in $PATH:
#   cd ~/.games && ls`,
    },
    '.games': { files: { snake: { run: snake }, tetris: { run: tetris } } },
};

let ready;        // resolves once /fs.json is loaded
let home;         // the ~/ folder. A node with `files` is a folder; `url` opens it, `run` executes it.
let jekyll;
let cwd = [];     // current folder, as names below ~
let running;      // the game being played
let commandHistory = [];
let historyIndex = 0;
try {
    commandHistory = JSON.parse(local('history')) ?? [];
} catch {}

const span = (text, className = '') => Object.assign(document.createElement('span'), { textContent: text, className });
const link = (text, href, className = '') => Object.assign(document.createElement('a'), { textContent: text, href, className });
const pathOf = (parts) => ['~', ...parts].join('/');
const promptNodes = () => [span('pexers@github', 't-muted'), ':', span(pathOf(cwd), 't-path'), '$'];
const scrollDown = () => (screen.scrollTop = screen.scrollHeight);
const saveSession = () => terminal.open && session('terminal', output.innerHTML);

function print(...parts) {
    const line = document.createElement('div');
    line.append(...parts);
    output.append(line);
    while (output.childElementCount > 500) output.firstElementChild.remove();
    return line;
}

function updatePrompt() {
    promptLabel.replaceChildren(...promptNodes());
    title.textContent = `pexers@github: ${pathOf(cwd)}`;
}

// Turns "~/diy", "../whoami", "./x.md" or "" (the current folder) into { node, parts }, or null.
function resolve(path) {
    const parts = /^[~/]/.test(path) ? [] : [...cwd];
    for (const name of path.replace(/^~/, '').split('/')) {
        if (name === '..') parts.pop();
        else if (name && name !== '.') parts.push(name);
    }
    let node = home;
    for (const name of parts) {
        node = node.files && Object.hasOwn(node.files, name) ? node.files[name] : null;
        if (!node) return null;
    }
    return { node, parts };
}

const visible = (node, all) => Object.entries(node.files).filter(([name]) => all || !name.startsWith('.'));

function entry(name, node) {
    if (node.files) return node.url ? link(`${name}/`, node.url, 't-dir') : span(`${name}/`, 't-dir');
    if (node.run) return span(name, 't-accent');
    return node.url ? link(name, node.url) : span(name);
}

function go(url) {
    saveSession();
    location.href = url;
}

async function loadHome() {
    let data = { home: {} };
    try {
        data = await (await fetch(fsUrl)).json();
    } catch {
        print('pexsh: could not read the file system');
    }
    jekyll = data.jekyll;
    home = { files: { ...data.home, ...HIDDEN } };
    const parts = pagePath.split('/').slice(1);
    cwd = resolve(pagePath)?.node.files ? parts : parts.slice(0, -1);
}

async function openTerminal() {
    if (!terminal.open) {
        terminal.showModal();
        restoreTerminalWindow();
    }
    if (!ready) {
        output.innerHTML = session('terminal') ?? ''; // the session from the previous page, if any
        ready = loadHome();
    }
    await ready;
    if (!output.hasChildNodes()) motd();
    updatePrompt();
    if (!running) input.focus();
    scrollDown();
    saveSession();
}

function motd() {
    const last = local('lastLogin');
    print('pexsh 1.0, a tiny shell for this site. Type ', span('help', 't-path'), ' to list commands.');
    if (last) print(span(`Last login: ${new Date(Number(last)).toString().slice(0, 24)}`, 't-muted'));
    local('lastLogin', Date.now());
}

async function run(line) {
    print(...promptNodes(), ' ', line);
    line = line.trim();
    const [name, ...args] = line.split(/\s+/);
    if (name) {
        if (commandHistory.at(-1) !== line) commandHistory = [...commandHistory, line].slice(-100);
        local('history', JSON.stringify(commandHistory));
        await ready;
        try {
            if (name.includes('/')) execute(name);
            else if (Object.hasOwn(commands, name)) await commands[name](args);
            else if (resolve(name)?.node.run) print(`pexsh: ${name}: command not found. Did you mean ./${name}?`);
            else print(`pexsh: ${name}: command not found`);
        } catch (error) {
            print(`${name}: ${error.message}`);
        }
    }
    scrollDown();
    saveSession();
}

function execute(path) {
    const found = resolve(path);
    if (!found) print(`pexsh: ${path}: No such file or directory`);
    else if (found.node.files) print(`pexsh: ${path}: Is a directory`);
    else if (found.node.run) play(found.node.run());
    else print(`pexsh: ${path}: Permission denied`);
}

const commands = {
    help() {
        const usage = [
            ['ls [-la] [dir]', 'list files'],
            ['cd [dir]', 'change folder'],
            ['cat <file>', 'print a page'],
            ['open <file>', 'open a page'],
            ['tree [-a]', 'show every file'],
            ['neofetch', 'system info'],
            ['sidebar [cmd]', 'show, hide, toggle, width <px>, reset'],
            ['pwd  whoami  date  echo  history  clear  exit', ''],
        ];
        for (const [command, text] of usage) print(command.padEnd(16), span(text, 't-muted'));
        print(span('Tab completes, ↑ ↓ browse history, Esc closes. Like on any UNIX box, some files are hidden.', 't-muted'));
    },

    ls(args) {
        const flags = args.filter((arg) => arg.startsWith('-')).join('');
        const target = args.find((arg) => !arg.startsWith('-')) ?? '';
        const found = resolve(target);
        if (!found) return print(`ls: cannot access '${target}': No such file or directory`);
        const entries = found.node.files ? visible(found.node, flags.includes('a')) : [[found.parts.at(-1), found.node]];
        if (!flags.includes('l')) return entries.length && print(...entries.flatMap(([name, node], i) => [i ? '  ' : '', entry(name, node)]));
        for (const [name, node] of entries) {
            const mode = node.files ? 'drwxr-xr-x' : node.run ? '-rwxr-xr-x' : '-rw-r--r--';
            print(span(`${mode}  ${(node.date ?? '').padEnd(10)}  `, 't-muted'), entry(name, node), span(node.title ? `  ${node.title}` : '', 't-muted'));
        }
    },

    cd([target = '~']) {
        const found = resolve(target);
        if (!found) return print(`cd: no such file or directory: ${target}`);
        if (!found.node.files) return print(`cd: not a directory: ${target}`);
        cwd = found.parts;
        updatePrompt();
        if (found.node.url && found.node.url !== location.pathname) go(found.node.url);
    },

    async cat([target]) {
        for (const [part, className = ''] of await read('cat', target) ?? []) print(part).className = className;
    },

    // The site is read-only, and so is vim: it shows the file, and saving fails like the real thing.
    async vim([target]) {
        if (!target) return print(span('~\n~              VIM - Vi IMproved\n~\n~       type  :q<Enter>  to exit\n~', 't-muted'));
        const lines = await read('vim', target);
        if (!lines) return;
        for (const [part, className = ''] of lines) print(part).className = className;
        const text = lines.map(([part]) => part.textContent ?? part).join('\n');
        print(span(`"${target}" [readonly] ${text.split('\n').length}L, ${new Blob([text]).size}B`, 't-muted'));
    },
    ':w': () => print("E45: 'readonly' option is set (add ! to override)"),
    ':w!': () => print("E212: Can't open file for writing"),
    ':q': () => print(span('You exited vim. Few can say that.', 't-muted')),

    open([target]) {
        if (!target) return print('usage: open <file>');
        const found = resolve(target);
        if (!found?.node.url) return print(`open: ${target}: No such file or directory`);
        go(found.node.url);
    },

    tree(args) {
        const all = args.includes('-a');
        let folders = 0;
        let files = 0;
        const walk = (node, indent) => {
            const entries = visible(node, all);
            entries.forEach(([name, child], i) => {
                const last = i === entries.length - 1;
                print(span(indent + (last ? '└── ' : '├── '), 't-muted'), entry(name, child));
                if (child.files) {
                    folders++;
                    walk(child, indent + (last ? '    ' : '│   '));
                } else files++;
            });
        };
        print(span('~', 't-dir'));
        walk(home, '');
        print(span(`\n${folders} directories, ${files} files`, 't-muted'));
    },

    neofetch() {
        const guides = visible(home).flatMap(([, node]) => (node.files ? Object.values(node.files) : []));
        const first = guides.map((guide) => guide.date).sort()[0];
        const uptime = first ? `${Math.floor((Date.now() - Date.parse(first)) / 864e5)} days` : 'just booted';
        const art = [
            '┌────────────┐',
            '│ $ ls ~     │',
            '│ diy/       │',
            '│ whoami     │',
            '│ $ █        │',
            '└─────┬──────┘',
            '   ───┴───   ',
        ];
        const info = [
            ['', 'pexers@github'],
            ['', '─────────────'],
            ['OS', 'GitHub Pages'],
            ['Host', location.host],
            ['Kernel', `Jekyll ${jekyll ?? '?'}`],
            ['Shell', 'pexsh 1.0'],
            ['Uptime', uptime],
            ['Packages', `${guides.length} guides`],
            ['Resolution', `${innerWidth}x${innerHeight}`],
            ['Theme', 'dark, mono, a pinch of yellow'],
        ];
        info.forEach(([key, value], i) => print(span(`${art[i] ?? ''}`.padEnd(16), 't-muted'), key ? span(`${key}: `, 't-dir') : '', value));
        const palette = ['--bg', '--surface', '--border-strong', '--text-muted', '--text', '--heading', '--accent'];
        print(' '.repeat(16), ...palette.map((color) => Object.assign(span('███'), { style: `color: var(${color})` })));
    },

    sidebar([action, value]) {
        if (action === 'show' || action === 'hide') showSidebar(action === 'show');
        else if (action === 'toggle') showSidebar();
        else if (action === 'reset') setSidebarWidth(null);
        else if (action === 'width' && Number(value)) setSidebarWidth(Number(value));
        else if (action) return print('usage: sidebar [show|hide|toggle|width <px>|reset]');
        print(`sidebar: ${sidebarShown() ? 'shown' : 'hidden'}, ${sidebarWidth()}px (${minWidth}-${maxWidth}px)`);
    },

    pwd: () => print(pathOf(cwd)),
    whoami: () => print('pexers'),
    date: () => print(new Date().toString()),
    echo: (args) => print(args.join(' ')),
    history: () => commandHistory.forEach((line, i) => print(`${String(i + 1).padStart(4)}  ${line}`)),
    clear: () => output.replaceChildren(),
    exit: () => terminal.close(),
    sudo: () => print('pexers is not in the sudoers file. This incident will be reported.'),
    rm: (args) => print(args.length ? `rm: cannot remove '${args.at(-1)}': Read-only file system` : 'rm: missing operand'),
};
commands.ll = (args) => commands.ls(['-l', ...args]);
commands.please = commands.sudo;
commands.less = commands.cat;
commands.vi = commands.vim;
commands[':wq'] = commands[':w'];
commands[':wq!'] = commands[':w!'];
commands[':q!'] = commands[':q'];

// A file's text as [text or node, className] lines, or null after printing why it can't be read.
async function read(command, target) {
    if (!target) return print(`usage: ${command} <file>`) && null;
    const found = resolve(target);
    const error = !found ? 'No such file or directory' : found.node.files ? 'Is a directory' : '';
    if (error) return print(`${command}: ${target}: ${error}`) && null;
    const { node } = found;
    if (node.text) return [[node.text]];
    if (node.run) return [[span('^?ELF^B^A^A^@ ▒▒▒▒ ▒▒ ▒▒▒▒▒▒▒ ▒▒▒ (a binary: run it instead)', 't-muted')]];
    const page = new DOMParser().parseFromString(await (await fetch(node.url)).text(), 'text/html');
    const lines = node.title ? [[span(`---\ntitle: ${node.title}\ndate: ${node.date}\n---`, 't-muted')]] : [];
    const marks = { H2: '# ', H3: '## ', H4: '### ' };
    for (const block of page.querySelector('.page-content')?.children ?? []) {
        const text = block.matches('ul, ol')
            ? [...block.children].map((item) => `  - ${item.textContent.trim().replace(/\s+/g, ' ')}`).join('\n')
            : block.matches('pre') ? block.textContent.trimEnd() : block.textContent.trim().replace(/\s+/g, ' ');
        if (text) lines.push([`${marks[block.tagName] ?? ''}${text}`, 't-block']);
    }
    return lines;
}

// Tab: complete a command, or a path after it. Several matches are listed.
function complete() {
    const words = input.value.split(' ');
    const word = words.at(-1);
    let folder = '';
    let options;
    if (words.length === 1 && !word.includes('/')) {
        options = Object.keys(commands).filter((name) => name.startsWith(word) && (name[0] !== ':' || word[0] === ':'));
    } else {
        folder = word.slice(0, word.lastIndexOf('/') + 1);
        const base = word.slice(folder.length);
        const found = resolve(folder);
        options = found?.node.files
            ? visible(found.node, base.startsWith('.'))
                .filter(([name]) => name.startsWith(base))
                .map(([name, node]) => folder + name + (node.files ? '/' : ' '))
            : [];
    }
    if (options.length === 1) {
        words[words.length - 1] = options[0].replace(/^(\w+)$/, '$1 ');
    } else if (options.length > 1) {
        const common = options.reduce((a, b) => {
            let i = 0;
            while (i < a.length && a[i] === b[i]) i++;
            return a.slice(0, i);
        });
        if (common.length > word.length) words[words.length - 1] = common;
        else {
            print(...promptNodes(), ' ', input.value);
            print(options.map((option) => option.slice(folder.length).trim()).join('  '));
            scrollDown();
        }
    }
    input.value = words.join(' ');
}

form.addEventListener('submit', (event) => {
    event.preventDefault();
    const line = input.value;
    input.value = '';
    historyIndex = commandHistory.length + 1;
    run(line);
});

input.addEventListener('keydown', (event) => {
    const key = event.ctrlKey ? `Ctrl+${event.key.toLowerCase()}` : event.key;
    if (key === 'Tab') complete();
    else if (key === 'ArrowUp' || key === 'ArrowDown') {
        historyIndex = Math.max(0, Math.min(commandHistory.length, historyIndex + (key === 'ArrowUp' ? -1 : 1)));
        input.value = commandHistory[historyIndex] ?? '';
    } else if (key === 'Ctrl+l') {
        output.replaceChildren();
        saveSession();
    } else if (key === 'Ctrl+c' && input.selectionStart === input.selectionEnd && getSelection().isCollapsed) {
        print(...promptNodes(), ' ', `${input.value}^C`);
        input.value = '';
        scrollDown();
    } else if (key === '`' && !input.value) terminal.close();
    else return;
    event.preventDefault();
});

terminal.addEventListener('close', () => {
    running?.stop();
    session('terminal', null);
});
// 'close' fires asynchronously, so a reload right after Esc could still restore the terminal.
addEventListener('pagehide', () => terminal.open || session('terminal', null));
terminal.addEventListener('cancel', (event) => {
    if (!running) return;
    event.preventDefault(); // Esc quits the game first
    running.stop();
});
terminal.addEventListener('click', (event) => event.target === terminal && terminal.close()); // the backdrop
screen.addEventListener('click', (event) => {
    if (!running && !event.target.closest('a') && getSelection().isCollapsed) input.focus();
});

// Desktop: drag the title bar to move the window and the corner grip to resize it. Both are remembered;
// double-click the title bar to reset them.
const bar = terminal.querySelector('.terminal-bar');
const grip = terminal.querySelector('.terminal-grip');
let offset = [0, 0];

// Keeps at least 80px of the window, and the whole title bar, on screen
function placeTerminal(x, y) {
    const rect = terminal.getBoundingClientRect();
    const left = rect.left - offset[0];
    const top = rect.top - offset[1];
    offset = [
        Math.round(Math.min(innerWidth - 80 - left, Math.max(80 - rect.width - left, x))),
        Math.round(Math.min(innerHeight - bar.offsetHeight - top, Math.max(-top, y))),
    ];
    terminal.style.translate = `${offset[0]}px ${offset[1]}px`;
}

// `null` goes back to the size in _sass/_terminal.scss
function sizeTerminal(width, height) {
    const clamp = (value, min, max) => Math.round(Math.min(max, Math.max(min, value)));
    terminal.style.width = width ? `${clamp(width, 320, innerWidth - 16)}px` : '';
    terminal.style.height = height ? `${clamp(height, 200, innerHeight - 16)}px` : '';
}

function restoreTerminalWindow() {
    const [width, height] = (local('terminalSize') ?? '').split(',').map(Number);
    const [x, y] = (local('terminalOffset') ?? '0,0').split(',').map(Number);
    offset = [0, 0];
    terminal.style.translate = '';
    if (mobile.matches) return sizeTerminal(null, null);
    sizeTerminal(width, height);
    placeTerminal(x, y);
}

// Calls move(dx, dy) while the pointer drags `handle`, then done()
function drag(handle, event, move, done) {
    if (event.button !== 0 || mobile.matches || event.target.closest('button')) return;
    const update = (e) => move(e.clientX - event.clientX, e.clientY - event.clientY);
    event.preventDefault();
    handle.setPointerCapture(event.pointerId);
    terminal.classList.add('is-dragging');
    handle.addEventListener('pointermove', update);
    handle.addEventListener('lostpointercapture', () => {
        handle.removeEventListener('pointermove', update);
        terminal.classList.remove('is-dragging');
        done();
    }, { once: true });
}

bar.addEventListener('pointerdown', (event) => {
    const [x, y] = offset;
    drag(bar, event, (dx, dy) => placeTerminal(x + dx, y + dy), () => local('terminalOffset', offset.join(',')));
});

// The window is centered, so growing it by d moves its top-left corner by d/2: shift it back to pin that corner
grip.addEventListener('pointerdown', (event) => {
    const { width, height } = terminal.getBoundingClientRect();
    const [x, y] = offset;
    drag(grip, event, (dx, dy) => {
        sizeTerminal(width + dx, height + dy);
        const now = terminal.getBoundingClientRect();
        placeTerminal(x + (now.width - width) / 2, y + (now.height - height) / 2);
    }, () => {
        const now = terminal.getBoundingClientRect();
        local('terminalSize', `${now.width},${now.height}`);
        local('terminalOffset', offset.join(','));
    });
});

bar.addEventListener('dblclick', (event) => {
    if (event.target.closest('button') || mobile.matches) return;
    local('terminalOffset', null);
    local('terminalSize', null);
    restoreTerminalWindow();
});

addEventListener('resize', () => terminal.open && restoreTerminalWindow());

historyIndex = commandHistory.length;
if (session('terminal') !== null) openTerminal();

/* Games, run from ~/.games. A game has a score, a help line, input(action), tick() -> ms until
   the next tick, render() -> text frame ("{...}" is highlighted), and sets `over` when lost. */

const ACTIONS = { ArrowUp: 'up', w: 'up', ArrowDown: 'down', s: 'down', ArrowLeft: 'left', a: 'left', ArrowRight: 'right', d: 'right', ' ': 'drop', q: 'quit' };
const paint = (frame) => frame.split(/\{([^}]*)\}/).map((part, i) => (i % 2 ? span(part, 't-accent') : part));

function play(game) {
    const best = Number(local(`best-${game.name}`)) || 0;
    const status = print();
    const board = Object.assign(document.createElement('pre'), { className: 'game', tabIndex: -1 });
    let timer;
    let touch;
    const draw = () => {
        status.textContent = `${game.name}  score ${game.score}  best ${Math.max(best, game.score)}${game.info?.() ?? ''}  ·  ${game.help}`;
        board.replaceChildren(...paint(game.render()));
    };
    const act = (action) => {
        if (running?.stop !== stop) return;
        if (action === 'quit') return stop();
        game.input(action);
        if (game.over) stop();
        else draw();
    };
    const tick = () => {
        const delay = game.tick();
        if (game.over) return stop();
        draw();
        timer = setTimeout(tick, delay);
    };
    const onKey = (event) => {
        // Ctrl+C interrupts, like SIGINT (unless text is selected: then it copies)
        if (event.ctrlKey && event.key.toLowerCase() === 'c' && getSelection().isCollapsed) {
            event.preventDefault();
            event.stopPropagation();
            return stop('^C');
        }
        const action = ACTIONS[event.key.length === 1 ? event.key.toLowerCase() : event.key];
        if (!action || event.ctrlKey || event.metaKey || event.altKey) return;
        event.preventDefault();
        event.stopPropagation();
        act(action);
    };
    const onTouchStart = (event) => (touch = event.changedTouches[0]);
    const onTouchEnd = (event) => {
        const dx = event.changedTouches[0].clientX - touch.clientX;
        const dy = event.changedTouches[0].clientY - touch.clientY;
        const gesture = Math.max(Math.abs(dx), Math.abs(dy)) < 20 ? 'tap'
            : Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
        event.preventDefault();
        act(game.touch?.[gesture] ?? gesture);
    };
    function stop(signal) {
        if (running?.stop !== stop) return;
        clearTimeout(timer);
        document.removeEventListener('keydown', onKey, true);
        board.removeEventListener('touchstart', onTouchStart);
        board.removeEventListener('touchend', onTouchEnd);
        running = null;
        terminal.classList.remove('is-playing');
        draw();
        if (signal) print(signal);
        const record = game.score > best;
        if (record) local(`best-${game.name}`, game.score);
        print(`${game.over ? 'Game over' : 'Quit'}. Score ${game.score}${record ? ', a new best!' : ''}`);
        if (terminal.open) input.focus();
        scrollDown();
        saveSession();
    }
    output.append(board);
    running = { stop };
    terminal.classList.add('is-playing');
    document.addEventListener('keydown', onKey, true);
    board.addEventListener('touchstart', onTouchStart, { passive: true });
    board.addEventListener('touchend', onTouchEnd);
    board.focus();
    draw();
    scrollDown();
    timer = setTimeout(tick, 400);
}

function snake() {
    const width = mobile.matches ? 15 : 20;
    const height = 12;
    const moves = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
    const body = [[4, 6], [3, 6], [2, 6]];
    const queue = [];
    let direction = moves.right;
    let food;
    const at = (x, y) => body.some(([bx, by]) => bx === x && by === y);
    const placeFood = () => {
        const free = [];
        for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (!at(x, y)) free.push([x, y]);
        food = free[Math.floor(Math.random() * free.length)] ?? [-1, -1];
    };
    placeFood();
    const game = { name: 'snake', score: 0, help: 'arrows/WASD or swipe, q or ^C quits' };
    game.input = (action) => {
        const next = moves[action];
        const last = queue.at(-1) ?? direction;
        if (next && queue.length < 3 && !(next[0] === -last[0] && next[1] === -last[1])) queue.push(next);
    };
    game.tick = () => {
        direction = queue.shift() ?? direction;
        const [x, y] = [body[0][0] + direction[0], body[0][1] + direction[1]];
        if (x < 0 || y < 0 || x >= width || y >= height || at(x, y)) return (game.over = true);
        body.unshift([x, y]);
        if (x === food[0] && y === food[1]) {
            game.score++;
            placeFood();
        } else body.pop();
        return Math.max(60, 140 - game.score * 4);
    };
    game.render = () => {
        const rows = [`┌${'──'.repeat(width)}┐`];
        for (let y = 0; y < height; y++) {
            let row = '│';
            for (let x = 0; x < width; x++) row += at(x, y) ? '██' : x === food[0] && y === food[1] ? '{██}' : '  ';
            rows.push(`${row}│`);
        }
        rows.push(`└${'──'.repeat(width)}┘`);
        return rows.join('\n');
    };
    return game;
}

// In the style of the original 1984 Tetris on the Elektronika 60
function tetris() {
    const width = 10;
    const height = 20;
    const PIECES = ['4 0,1 1,1 2,1 3,1', '2 0,0 1,0 0,1 1,1', '3 1,0 0,1 1,1 2,1', '3 1,0 2,0 0,1 1,1', '3 0,0 1,0 1,1 2,1', '3 0,0 0,1 1,1 2,1', '3 2,0 0,1 1,1 2,1']
        .map((piece) => piece.split(' ').map((cell) => cell.split(',').map(Number)));
    const grid = Array.from({ length: height }, () => Array(width).fill(false));
    const randomPiece = () => {
        const [[size], ...cells] = PIECES[Math.floor(Math.random() * PIECES.length)];
        return { size, cells, x: Math.floor((width - size) / 2), y: 0 };
    };
    const fits = (cells, px, py) => cells.every(([x, y]) => px + x >= 0 && px + x < width && py + y < height && !grid[py + y][px + x]);
    let piece = randomPiece();
    let next = randomPiece();
    let lines = 0;
    const level = () => 1 + Math.floor(lines / 10);
    const move = (dx, dy) => fits(piece.cells, piece.x + dx, piece.y + dy) && ((piece.x += dx), (piece.y += dy), true);
    const game = {
        name: 'tetris',
        score: 0,
        help: mobile.matches ? 'tap rotates, swipe moves, swipe down drops' : '←→ move, ↑ rotate, ↓ down, space drops, q or ^C quits',
        touch: { tap: 'up', down: 'drop' },
        info: () => `  lines ${lines}  level ${level()}`,
    };
    const lock = () => {
        for (const [x, y] of piece.cells) grid[piece.y + y][piece.x + x] = true;
        let cleared = 0;
        for (let y = height - 1; y >= 0; ) {
            if (grid[y].every(Boolean)) {
                grid.splice(y, 1);
                grid.unshift(Array(width).fill(false));
                cleared++;
            } else y--;
        }
        game.score += [0, 100, 300, 500, 800][cleared] * level();
        lines += cleared;
        [piece, next] = [next, randomPiece()];
        if (!fits(piece.cells, piece.x, piece.y)) game.over = true;
    };
    game.input = (action) => {
        if (action === 'left') move(-1, 0);
        else if (action === 'right') move(1, 0);
        else if (action === 'down') move(0, 1) || lock();
        else if (action === 'drop') {
            while (move(0, 1));
            lock();
        } else if (action === 'up') {
            const turned = piece.cells.map(([x, y]) => [piece.size - 1 - y, x]);
            const kick = [0, -1, 1, -2, 2].find((dx) => fits(turned, piece.x + dx, piece.y));
            if (kick !== undefined) Object.assign(piece, { cells: turned, x: piece.x + kick });
        }
    };
    game.tick = () => {
        game.input('down');
        return Math.max(100, 800 - (level() - 1) * 70);
    };
    game.render = () => {
        const falling = new Set(piece.cells.map(([x, y]) => `${piece.x + x},${piece.y + y}`));
        const preview = [0, 1].map((y) => [0, 1, 2, 3].map((x) => (next.cells.some(([cx, cy]) => cx === x && cy === y) ? '[]' : '  ')).join(''));
        const side = ['', '   next', `   ${preview[0]}`, `   ${preview[1]}`];
        const rows = grid.map((row, y) => `<!${row.map((full, x) => (falling.has(`${x},${y}`) ? '{[]}' : full ? '[]' : ' .')).join('')}!>${side[y] ?? ''}`);
        rows.push(`<!${'=='.repeat(width)}!>`, `  ${'\\/'.repeat(width)}`);
        return rows.join('\n');
    };
    return game;
}
