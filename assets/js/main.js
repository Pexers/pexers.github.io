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

// Android's monospace font has no box-drawing or block characters (─ │ ┌ █), so the browser borrows them from
// fonts of another width and the columns drift. Each one gets its own cell, exactly one character wide.
const cells = (text) => text.split(/([\u2500-\u259f])/).filter(Boolean)
    .map((part) => (/^[\u2500-\u259f]$/.test(part) ? Object.assign(document.createElement('span'), { textContent: part, className: 'cell' }) : part));
const span = (text, className = '') => {
    const element = Object.assign(document.createElement('span'), { className });
    element.append(...cells(text));
    return element;
};
const link = (text, href, className = '') => Object.assign(document.createElement('a'), { textContent: text, href, className });
const pathOf = (parts) => ['~', ...parts].join('/');
const promptNodes = () => [span('pexers@github', 't-muted'), ':', span(pathOf(cwd), 't-path'), '$'];
const scrollDown = () => (screen.scrollTop = screen.scrollHeight);
const saveSession = () => terminal.open && session('terminal', output.innerHTML);

function row(parts, className = '') {
    const line = document.createElement('div');
    line.className = className;
    line.append(...parts);
    return line;
}

function print(...parts) {
    const line = output.appendChild(row(parts));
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

    async vim([target]) {
        if (!target) return editor();
        const lines = await read('vim', target);
        if (lines) editor(target, lines);
    },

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
        options = Object.keys(commands).filter((name) => name.startsWith(word));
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
    if (running?.command) return running.command(line); // vim's : line
    historyIndex = commandHistory.length + 1;
    run(line);
});

input.addEventListener('keydown', (event) => {
    if (running) return;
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
    event.preventDefault(); // Esc quits the game first (vim just leaves its : line)
    (running.escape ?? running.stop)();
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

/* Full-screen programs (the games and vim). Like on a real terminal, they take over the whole window
   (the "alternate screen") and hand the shell back on exit. `running` is the program: { stop, escape, command }.
   Esc calls escape (or stop), and Enter on the input line calls command. */

function takeOver(view, program) {
    running = program;
    view.classList.add('fullscreen');
    form.before(view);
    terminal.classList.add('is-fullscreen');
}

function giveBack(view, ...lines) {
    view.remove();
    running = null;
    terminal.classList.remove('is-fullscreen', 'is-typing');
    updatePrompt();
    for (const line of lines) print(line);
    if (terminal.open) input.focus();
    scrollDown();
    saveSession();
}

// vim on a read-only file. Normal and insert modes, the usual motions and edits, undo and redo, all with
// vim's real messages: the first change warns (W10), :w is refused (E45), and :q with changes too (E37).
// :q! throws the changes away. Nothing is ever saved.
const coarse = matchMedia('(pointer: coarse)');

function editor(name, lines = []) {
    const original = lines.map(([part]) => part.textContent ?? part).join('\n\n');
    let rows = original.split('\n');
    let r = 0;
    let c = 0;
    let want = 0; // the column j and k aim for, like vim's curswant
    let insert = false;
    let typing = false; // on the : line, which is the terminal's own input
    let warned = false;
    let pending = null; // an operator (d, c, y) or g, r, Z waiting for its next key
    let count = '';
    let register = { text: '', line: false };
    let timer;
    const undo = [];
    const redo = [];

    const view = document.createElement('div');
    const page = Object.assign(document.createElement('div'), { className: 'vim-page', tabIndex: -1 });
    const message = span('');
    const ruler = span('', 't-muted');
    view.append(page, row([message, ruler], 'vim-status'));
    const intro = name ? null : Object.assign(document.createElement('div'), {
        className: 'vim-intro',
        textContent: 'VIM - Vi IMproved\n\nedit away, nothing here is ever saved\n\ntype  :q<Enter>  to exit',
    });
    if (intro) view.append(intro);
    const say = (text, className = '') => Object.assign(message, { textContent: text, className });
    const opened = () => say(name ? `"${name}" [readonly] ${rows.length}L, ${new Blob([rows.join('\n')]).size}B` : '');
    opened();

    const modified = () => rows.join('\n') !== original;
    const lineHeight = () => parseFloat(getComputedStyle(page).lineHeight);
    const firstNonBlank = (i) => Math.max(0, rows[i].search(/\S/));
    const kind = (ch) => (ch === undefined || /\s/.test(ch) ? 0 : /\w/.test(ch) ? 1 : 2);

    function render() {
        r = Math.max(0, Math.min(r, rows.length - 1));
        c = Math.max(0, Math.min(c, rows[r].length - (insert ? 0 : 1))); // normal mode sits on a character
        const text = rows[r];
        const cursor = span(text[c] ?? ' ', 'vim-cursor');
        page.replaceChildren(...rows.map((line, i) => row(i === r ? [text.slice(0, c), cursor, text.slice(c + 1)] : [line])));
        if (intro && modified()) intro.remove();
        const free = page.clientHeight - page.lastChild.offsetTop - page.lastChild.offsetHeight;
        for (let i = Math.floor(free / lineHeight()); i > 0; i--) page.append(row(['~'], 't-muted'));
        const line = cursor.parentNode;
        if (line.offsetTop < page.scrollTop || line.offsetHeight > page.clientHeight) page.scrollTop = line.offsetTop;
        else if (line.offsetTop + line.offsetHeight > page.scrollTop + page.clientHeight) {
            page.scrollTop = line.offsetTop + line.offsetHeight - page.clientHeight;
        }
        update();
    }

    function update() {
        const max = page.scrollHeight - page.clientHeight;
        const where = max <= 0 ? 'All' : page.scrollTop <= 0 ? 'Top' : page.scrollTop >= max - 1 ? 'Bot' : `${Math.round((100 * page.scrollTop) / max)}%`;
        const empty = rows.length === 1 && !rows[0];
        ruler.textContent = `${empty ? '0,0-1' : `${r + 1},${rows[r] ? c + 1 : '0-1'}`}      ${where}`;
    }

    // The first change to the file warns once, like vim. In insert mode, "-- INSERT --" comes back after a second.
    function warn() {
        if (warned || !modified()) return;
        warned = true;
        say('W10: Warning: Changing a readonly file');
        clearTimeout(timer);
        timer = setTimeout(() => insert && say('-- INSERT --', 'vim-mode'), 1000);
    }

    const snapshot = () => {
        undo.push({ rows: [...rows], r, c });
        redo.length = 0;
    };
    const unchanged = () => undo.at(-1)?.rows.join('\n') === rows.join('\n');
    // One undo step per command
    function edit(change) {
        snapshot();
        change();
        if (unchanged()) undo.pop();
    }
    function restore(from, to) {
        const state = from.pop();
        if (!state) return say(from === undo ? 'Already at oldest change' : 'Already at newest change');
        to.push({ rows: [...rows], r, c });
        ({ rows, r, c } = state);
        want = c;
        say(from === undo ? `1 change; before #${undo.length + 1}` : `1 change; after #${undo.length}`);
    }

    function goLine(i) {
        r = Math.max(0, Math.min(rows.length - 1, i));
        c = want = firstNonBlank(r);
    }
    // Index after the word at i and the blanks that follow it
    function wordEnd(text, i) {
        const k = kind(text[i]);
        if (k) while (i < text.length && kind(text[i]) === k) i++;
        while (i < text.length && !kind(text[i])) i++;
        return i;
    }
    function nextWord() {
        const i = wordEnd(rows[r], c);
        if (i < rows[r].length || r === rows.length - 1) c = i;
        else c = firstNonBlank(++r);
    }
    function previousWord() {
        let text = rows[r];
        let i = c;
        while (i > 0 && !kind(text[i - 1])) i--;
        if (i === 0 && r > 0 && (c === 0 || !kind(text[0]))) {
            text = rows[--r];
            i = text.length;
            while (i > 0 && !kind(text[i - 1])) i--;
        }
        const k = kind(text[i - 1]);
        while (k && i > 0 && kind(text[i - 1]) === k) i--;
        c = i;
    }

    // Cursor motions, shared by both modes. Returns whether `key` was one.
    function move(key, n = 1) {
        const height = Math.max(1, Math.floor(page.clientHeight / lineHeight()));
        const half = Math.ceil(height / 2);
        const vertical = {
            j: n, ArrowDown: n, Enter: n, '+': n, k: -n, ArrowUp: -n, '-': -n,
            'Ctrl+f': height * n, PageDown: height * n, 'Ctrl+b': -height * n, PageUp: -height * n, 'Ctrl+d': half, 'Ctrl+u': -half,
        };
        if (key in vertical) {
            r = Math.max(0, Math.min(rows.length - 1, r + vertical[key]));
            if (/Ctrl|Page/.test(key)) page.scrollBy(0, vertical[key] * lineHeight()); // the screen moves with the cursor
            if (['Enter', '+', '-'].includes(key)) c = want = firstNonBlank(r);
            else c = want;
            return true;
        }
        const horizontal = {
            h: () => (c -= n), ArrowLeft: () => (c -= n), Backspace: () => (c -= n),
            l: () => (c += n), ArrowRight: () => (c += n), ' ': () => (c += n),
            0: () => (c = 0), Home: () => (c = 0), '^': () => (c = firstNonBlank(r)),
            $: () => (c = Infinity), End: () => (c = Infinity),
            w: () => { for (let i = 0; i < n; i++) nextWord(); },
            b: () => { for (let i = 0; i < n; i++) previousWord(); },
        };
        if (!(key in horizontal)) return false;
        horizontal[key]();
        c = Math.max(0, Math.min(c, rows[r].length - (insert ? 0 : 1)));
        want = key === '$' || key === 'End' ? Infinity : c;
        return true;
    }

    // Removes characters [from, to) of the cursor line into the register
    function cut(from, to) {
        const text = rows[r];
        register = { text: text.slice(from, to), line: false };
        rows[r] = text.slice(0, from) + text.slice(to);
        c = want = from;
    }
    function put(after) {
        const { text, line } = register;
        if (line) {
            const at = r + (after ? 1 : 0);
            rows.splice(at, 0, ...text.split('\n'));
            return goLine(at);
        }
        const at = Math.min(rows[r].length, c + (after && rows[r] ? 1 : 0));
        rows[r] = rows[r].slice(0, at) + text + rows[r].slice(at);
        c = want = at + text.length - 1;
    }
    function insertText(text) {
        const [first, ...more] = text.split(/\r?\n/);
        const line = rows[r];
        if (!more.length) {
            rows[r] = line.slice(0, c) + first + line.slice(c);
            c += first.length;
        } else {
            rows.splice(r, 1, line.slice(0, c) + first, ...more.slice(0, -1), more.at(-1) + line.slice(c));
            r += more.length;
            c = more.at(-1).length;
        }
        want = c;
    }

    function startInsert() {
        snapshot(); // the whole insert is one undo step
        insert = true;
        view.classList.add('is-insert');
        say('-- INSERT --', 'vim-mode');
    }
    function stopInsert() {
        insert = false;
        view.classList.remove('is-insert');
        if (unchanged()) undo.pop();
        c = want = Math.max(0, c - 1);
        clearTimeout(timer);
        say('');
    }

    function insertKey(key) {
        const line = rows[r];
        if (key === 'Escape' || key === 'Ctrl+c' || key === 'Ctrl+[') stopInsert();
        else if (key === 'Enter') insertText('\n');
        else if (key === 'Tab') insertText('\t');
        else if (key === 'Backspace') {
            if (c > 0) rows[r] = line.slice(0, c - 1) + line.slice(c--);
            else if (r > 0) {
                c = rows[r - 1].length;
                rows.splice(r - 1, 2, rows[r - 1] + line);
                r--;
            }
            want = c;
        } else if (key === 'Delete') {
            if (c < line.length) rows[r] = line.slice(0, c) + line.slice(c + 1);
            else if (r < rows.length - 1) rows.splice(r, 2, line + rows[r + 1]);
        } else if (key.length === 1) insertText(key);
        else return move(key);
        return true;
    }

    // The second key of dd, cw, yy, gg, r<char>, ZZ...
    function operator({ op, n, counted }, key) {
        const line = rows[r];
        if (op === 'g' && key === 'g') goLine(counted ? n - 1 : 0);
        else if (op === 'Z' && key === 'Z') command('x');
        else if (op === 'Z' && key === 'Q') command('q!');
        else if (op === 'r' && key.length === 1 && c + n <= line.length) {
            edit(() => (rows[r] = line.slice(0, c) + key.repeat(n) + line.slice(c + n)));
            c += n - 1;
        } else if ('dcy'.includes(op) && key === op) {
            register = { text: rows.slice(r, r + n).join('\n'), line: true };
            if (op === 'd') edit(() => {
                rows.splice(r, n);
                if (!rows.length) rows.push('');
                goLine(r);
            });
            if (op === 'c') {
                startInsert();
                rows.splice(r, n, '');
                c = 0;
            }
        } else if ('dcy'.includes(op) && (key === 'w' || key === '$')) {
            let end = c;
            if (key === '$') end = line.length;
            else for (let i = 0; i < n; i++) end = wordEnd(line, end);
            if (op === 'c' && key === 'w') while (end > c + 1 && !kind(line[end - 1])) end--; // cw leaves the blanks, like ce
            if (op === 'y') register = { text: line.slice(c, end), line: false };
            else if (op === 'd') edit(() => cut(c, end));
            else {
                startInsert();
                cut(c, end);
            }
        }
        return true;
    }

    function normalKey(key) {
        if (pending) {
            const waiting = pending;
            pending = null;
            return key === 'Escape' || operator(waiting, key);
        }
        if (/^[1-9]$/.test(key) || (key === '0' && count)) return Boolean((count += key));
        const n = Number(count) || 1;
        const counted = Boolean(count);
        count = '';
        if (key.length === 1 && 'dcygrZ'.includes(key)) return Boolean((pending = { op: key, n, counted }));
        if (move(key, n)) return true;
        const line = rows[r];
        switch (key) {
            case 'G': goLine(counted ? n - 1 : rows.length - 1); break;
            case 'i': startInsert(); break;
            case 'a': startInsert(); c = Math.min(c + 1, line.length); break;
            case 'I': startInsert(); c = firstNonBlank(r); break;
            case 'A': startInsert(); c = line.length; break;
            case 'o': startInsert(); rows.splice(++r, 0, ''); c = 0; break;
            case 'O': startInsert(); rows.splice(r, 0, ''); c = 0; break;
            case 'x': edit(() => cut(c, Math.min(line.length, c + n))); break;
            case 'X': edit(() => cut(Math.max(0, c - n), c)); break;
            case 'D': edit(() => cut(c, line.length)); break;
            case 's': startInsert(); cut(c, Math.min(line.length, c + n)); break;
            case 'S': startInsert(); rows[r] = ''; c = 0; break;
            case 'C': startInsert(); cut(c, line.length); break;
            case 'p': edit(() => put(true)); break;
            case 'P': edit(() => put(false)); break;
            case 'J': edit(() => {
                for (let i = 0; i < Math.max(1, n - 1) && r < rows.length - 1; i++) {
                    const [a, b] = [rows[r].trimEnd(), rows[r + 1].trimStart()];
                    rows.splice(r, 2, a && b ? `${a} ${b}` : a + b);
                    c = want = a.length;
                }
            }); break;
            case '~': edit(() => {
                const end = Math.min(line.length, c + n);
                const flip = (ch) => (ch === ch.toUpperCase() ? ch.toLowerCase() : ch.toUpperCase());
                rows[r] = line.slice(0, c) + [...line.slice(c, end)].map(flip).join('') + line.slice(end);
                c = want = end;
            }); break;
            case 'u': restore(undo, redo); break;
            case 'Ctrl+r': restore(redo, undo); break;
            case ':': startTyping(); break;
            case 'Ctrl+g': say(`"${name || '[No Name]'}"${modified() ? ' [Modified]' : ''} [readonly] ${rows.length} lines --${Math.round((100 * (r + 1)) / rows.length)}%--`); break;
            case 'Ctrl+c': say('Type  :qa  and press <Enter> to exit Vim'); break;
            case 'Escape': break; // does nothing, like in vim
            default: return false;
        }
        return true;
    }

    function startTyping() {
        typing = true;
        terminal.classList.add('is-typing');
        promptLabel.textContent = ':';
        input.focus();
    }
    function stopTyping() {
        typing = false;
        input.value = '';
        terminal.classList.remove('is-typing');
        page.focus();
    }
    function command(line) {
        const cmd = line.trim();
        stopTyping();
        const write = name ? "E45: 'readonly' option is set (add ! to override)" : 'E32: No file name';
        const force = name ? `"${name}" E212: Can't open file for writing` : 'E32: No file name';
        const unsaved = 'E37: No write since last change (add ! to override)';
        if (/^\d+$/.test(cmd)) goLine(Number(cmd) - 1);
        else if (['q!', 'qa!', 'quit!', 'qall!', 'cq'].includes(cmd)) return stop(true);
        else if (['q', 'qa', 'quit', 'qall'].includes(cmd)) return modified() ? say(unsaved) : stop(true);
        else if (['x', 'xa', 'exit'].includes(cmd)) return modified() ? say(write) : stop(true); // :x only writes when changed
        else if (['w', 'wa', 'wq', 'wqa'].includes(cmd)) say(write);
        else if (['w!', 'wq!', 'x!'].includes(cmd)) say(force);
        else if (cmd === 'e!') {
            if (!name) return say('E32: No file name');
            edit(() => (rows = original.split('\n')));
            opened();
        } else if (cmd) say(`E492: Not an editor command: ${cmd}`);
        render();
    }

    const onKey = (event) => {
        if (event.metaKey || event.altKey) return;
        const key = event.ctrlKey ? `Ctrl+${event.key.toLowerCase()}` : event.key;
        if (key === 'Ctrl+c' && !getSelection().isCollapsed) return; // copy
        if (typing) {
            if (key === 'Escape' || key === 'Ctrl+c' || (key === 'Backspace' && !input.value)) stopTyping();
            else return; // typed into the : line
        } else if (!(insert ? insertKey(key) : normalKey(key)) && key.length !== 1 && key !== 'Tab') return; // Ctrl+V pastes, F12...
        event.preventDefault();
        event.stopPropagation();
        if (running?.stop !== stop) return; // quit
        if (!typing) render();
        warn();
    };
    function stop(quit) {
        if (running?.stop !== stop) return;
        clearTimeout(timer);
        document.removeEventListener('keydown', onKey, true);
        giveBack(view, ...(quit === true ? [span('You exited vim. Few can say that.', 't-muted')] : []));
    }

    takeOver(view, { stop, escape: stopTyping, command });
    document.addEventListener('keydown', onKey, true);
    page.addEventListener('paste', (event) => {
        if (!insert) return;
        event.preventDefault();
        insertText(event.clipboardData.getData('text'));
        render();
        warn();
    });
    // Scrolling away from the cursor brings it along, like in vim
    page.addEventListener('scroll', () => {
        const lines = [...page.children].slice(0, rows.length);
        const bottom = page.scrollTop + page.clientHeight;
        const line = lines[r];
        let i = -1;
        if (line.offsetTop + line.offsetHeight <= page.scrollTop) i = lines.findIndex((l) => l.offsetTop + l.offsetHeight > page.scrollTop);
        else if (line.offsetTop >= bottom) i = lines.findLastIndex((l) => l.offsetTop < bottom);
        if (i < 0) return update();
        r = i;
        c = want;
        render();
    });
    // A click puts the cursor there. Touch screens have no : key, so a tap opens the : line.
    page.addEventListener('click', (event) => {
        if (!getSelection().isCollapsed) return;
        if (coarse.matches) return startTyping();
        const line = event.target.closest('.vim-page > div');
        const i = [...page.children].indexOf(line);
        if (i < 0 || i >= rows.length) return;
        const range = document.caretRangeFromPoint?.(event.clientX, event.clientY);
        const at = document.caretPositionFromPoint?.(event.clientX, event.clientY)
            ?? (range && { offsetNode: range.startContainer, offset: range.startOffset });
        let column = 0;
        for (const node of line.childNodes) {
            if (at && node.contains(at.offsetNode)) {
                column += at.offset;
                break;
            }
            column += node.textContent.length;
        }
        r = i;
        c = want = column;
        render();
    });
    page.focus();
    render();
}
/* Games, run from ~/.games. A game has a score, a help line, input(action), tick() -> ms until
   the next tick, render() -> text frame ("{...}" is highlighted), and sets `over` when lost. */

const ACTIONS = { ArrowUp: 'up', w: 'up', ArrowDown: 'down', s: 'down', ArrowLeft: 'left', a: 'left', ArrowRight: 'right', d: 'right', ' ': 'drop', q: 'quit' };
const paint = (frame) => frame.split(/\{([^}]*)\}/).flatMap((part, i) => (i % 2 ? [span(part, 't-accent')] : cells(part)));

function play(game) {
    const best = Number(local(`best-${game.name}`)) || 0;
    const status = document.createElement('div');
    const board = Object.assign(document.createElement('pre'), { className: 'game', tabIndex: -1 });
    const view = Object.assign(document.createElement('div'), { className: 'game-screen' });
    view.append(status, board);
    let timer;
    let touch;
    let summary; // the lines printed back in the shell
    let countdown = 0; // seconds left on the game over screen
    // Shrinks the board (never grows it) so it and the status line fit the screen, e.g. a phone in landscape
    const fit = () => {
        const scale = parseFloat(board.style.fontSize) || 1;
        const [width, height] = [board.offsetWidth / scale, board.offsetHeight / scale];
        const room = view.clientHeight - status.offsetHeight - 16; // the gap and the board's margins
        board.style.fontSize = `${Math.min(1, view.clientWidth / width, room / height)}em`;
    };
    const draw = () => {
        const end = countdown && ['GAME OVER', ', back to the shell in ', `${countdown}s`, ` (${coarse.matches ? 'tap' : 'q'} skips)`]
            .map((part, i) => (i % 2 ? part : span(part, 't-accent')));
        status.replaceChildren(`${game.name}  score ${game.score}  best ${Math.max(best, game.score)}${game.info?.() ?? ''}  ·  `, ...(end || [game.help]));
        board.replaceChildren(...paint(game.render()));
        fit();
    };
    const act = (action) => {
        if (running?.stop !== stop) return;
        if (action === 'quit') return stop();
        if (countdown) return;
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
        act(countdown && gesture === 'tap' ? 'quit' : game.touch?.[gesture] ?? gesture);
    };
    const count = (seconds) => {
        if (!seconds) return stop();
        countdown = seconds;
        draw();
        timer = setTimeout(count, 1000, seconds - 1);
    };
    // The first call ends the game; when it was lost, the last frame stays up for a 5s countdown.
    // The next call (the countdown, q, ^C, Esc, or closing the terminal) hands the shell back.
    function stop(signal) {
        if (running?.stop !== stop) return;
        clearTimeout(timer);
        if (!summary) {
            const record = game.score > best;
            if (record) local(`best-${game.name}`, game.score);
            summary = [...(signal ? [signal] : []), `${game.over ? 'Game over' : 'Quit'}. Score ${game.score}${record ? ', a new best!' : ''}`];
            if (game.over && terminal.open) return count(5);
        }
        document.removeEventListener('keydown', onKey, true);
        giveBack(view, ...summary);
    }
    takeOver(view, { stop });
    document.addEventListener('keydown', onKey, true);
    board.addEventListener('touchstart', onTouchStart, { passive: true });
    board.addEventListener('touchend', onTouchEnd);
    board.focus();
    draw();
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
        help: coarse.matches ? 'tap rotates, swipe moves, swipe down drops' : '←→ move, ↑ rotate, ↓ down, space drops, q or ^C quits',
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
        const side = ['   next', '', `   ${preview[0]}`, `   ${preview[1]}`];
        const rows = grid.map((row, y) => `<!${row.map((full, x) => (falling.has(`${x},${y}`) ? '{[]}' : full ? '[]' : ' .')).join('')}!>${side[y] ?? ''}`);
        rows.push(`<!${'=='.repeat(width)}!>`, `  ${'\\/'.repeat(width)}`);
        return rows.join('\n');
    };
    return game;
}
