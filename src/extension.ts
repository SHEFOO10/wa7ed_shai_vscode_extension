import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import { execFile } from 'child_process';

const LAST_FIRE_KEY = 'shaiReminder.lastFireAt';
const SNOOZE_MINUTES = 10;
const HOUR_MS = 60 * 60 * 1000;

let timer: NodeJS.Timeout | undefined;
let ticker: NodeJS.Timeout | undefined;
let nextAt: number | undefined;
let pausedUntil = 0;
let statusBar: vscode.StatusBarItem | undefined;
let output: vscode.OutputChannel | undefined;

export function activate(context: vscode.ExtensionContext) {
    output = vscode.window.createOutputChannel('Shai Reminder');
    context.subscriptions.push(output);

    const getConfig = () => vscode.workspace.getConfiguration('shaiReminder');
    const intervalMs = () => {
        const minutes = getConfig().get<number>('intervalMinutes') ?? 30;
        return Math.max(1, minutes) * 60 * 1000;
    };
    const isEnabled = () => getConfig().get<boolean>('enabled') ?? true;

    const defaultSoundFile = () => path.join(context.extensionPath, 'assets', 'wa7ed_shai.wav');

    const getSoundFile = () => {
        const custom = (getConfig().get<string>('customSoundPath') ?? '').trim();
        if (custom === '') {
            return defaultSoundFile();
        }
        if (!fs.existsSync(custom)) {
            vscode.window.showWarningMessage(
                `Shai Reminder: the custom sound "${custom}" does not exist, using the default sound instead.`,
            );
            return defaultSoundFile();
        }
        return custom;
    };

    // ====== Sound ======
    const quoteForPowerShell = (p: string) => p.replace(/'/g, "''");

    const playSound = async () => {
        const sound = getSoundFile();
        if (!fs.existsSync(sound)) {
            vscode.window.showWarningMessage(`Shai Reminder: the sound file was not found: ${sound}`);
            return;
        }

        const isMp3 = path.extname(sound).toLowerCase() === '.mp3';

        if (process.platform === 'win32') {
            // System.Media.SoundPlayer only handles .wav, so use the WPF MediaPlayer for both.
            const script = [
                "$ErrorActionPreference = 'Stop'",
                'Add-Type -AssemblyName PresentationCore',
                '$player = New-Object System.Windows.Media.MediaPlayer',
                `$player.Open([uri]::new('${quoteForPowerShell(sound)}'))`,
                '$player.Play()',
                '$waited = 0',
                'while (-not $player.NaturalDuration.HasTimeSpan -and $waited -lt 3000) { Start-Sleep -Milliseconds 100; $waited += 100 }',
                'if ($player.NaturalDuration.HasTimeSpan) { $ms = [int]$player.NaturalDuration.TimeSpan.TotalMilliseconds } else { $ms = 4000 }',
                'if ($ms -lt 500) { $ms = 4000 }',
                'if ($ms -gt 15000) { $ms = 15000 }',
                'Start-Sleep -Milliseconds $ms',
                '$player.Stop()',
                '$player.Close()',
            ].join('; ');

            try {
                await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script]);
            } catch (err) {
                warnPlayFailed(sound, err);
            }
            return;
        }

        const candidates: Array<[string, string[]]> = [];
        if (process.platform === 'darwin') {
            candidates.push(['afplay', [sound]]);
        } else {
            if (isMp3) {
                candidates.push(['ffplay', ['-nodisp', '-autoexit', '-loglevel', 'error', sound]]);
                candidates.push(['mpv', ['--no-video', '--really-quiet', sound]]);
                candidates.push(['mpg123', ['-q', sound]]);
                candidates.push(['play', ['-q', sound]]);
            } else {
                candidates.push(['paplay', [sound]]);
                candidates.push(['aplay', ['-q', sound]]);
                candidates.push(['ffplay', ['-nodisp', '-autoexit', '-loglevel', 'error', sound]]);
                candidates.push(['play', ['-q', sound]]);
            }
        }

        const failures: string[] = [];
        for (const [cmd, args] of candidates) {
            try {
                const stderr = await run(cmd, args);
                // ffplay exits 0 even when it could not decode the file, so its error output is the signal
                if (cmd === 'ffplay' && stderr.trim() !== '') {
                    failures.push(`ffplay: ${stderr.trim().split('\n')[0]}`);
                    continue;
                }
                return;
            } catch (err) {
                failures.push(describeError(err));
            }
        }
        warnPlayFailed(sound, failures.join(' | '));
    };

    const run = (cmd: string, args: string[]) =>
        new Promise<string>((resolve, reject) => {
            execFile(cmd, args, { windowsHide: true, timeout: 20000 }, (err, _stdout, stderr) => {
                if (err) {
                    reject(err);
                } else {
                    resolve(String(stderr ?? ''));
                }
            });
        });

    const describeError = (err: unknown) => {
        if (err && typeof err === 'object' && 'message' in err) {
            return String((err as { message: unknown }).message).split('\n')[0];
        }
        return String(err);
    };

    const warnPlayFailed = (sound: string, detail: unknown) => {
        const message = `Shai Reminder could not play ${path.basename(sound)}: ${describeError(detail)}`;
        output?.appendLine(message);
        void vscode.window.showWarningMessage(message, 'Open Settings').then(pick => {
            if (pick === 'Open Settings') {
                void vscode.commands.executeCommand('workbench.action.openSettings', '@ext:SherifHamdy.wa7ed-shai');
            }
        });
    };

    // ====== Timer ======
    const clearTimer = () => {
        if (timer) {
            clearTimeout(timer);
            timer = undefined;
        }
    };

    const scheduleNext = (delayMs: number) => {
        clearTimer();
        if (!isEnabled()) {
            nextAt = undefined;
            updateStatusBar();
            return;
        }
        if (pausedUntil > Date.now()) {
            nextAt = pausedUntil;
            timer = setTimeout(onFire, pausedUntil - Date.now());
            updateStatusBar();
            return;
        }
        nextAt = Date.now() + delayMs;
        timer = setTimeout(onFire, delayMs);
        updateStatusBar();
    };

    const lockFilePath = () => path.join(context.globalStorageUri.fsPath, 'last-fire');

    const claimFire = (): boolean => {
        const now = Date.now();
        const guard = Math.min(intervalMs(), 45 * 1000);

        let lastOnDisk = 0;
        try {
            lastOnDisk = fs.statSync(lockFilePath()).mtimeMs;
        } catch {
            lastOnDisk = 0;
        }
        const lastInState = context.globalState.get<number>(LAST_FIRE_KEY) ?? 0;
        const last = Math.max(lastOnDisk, lastInState);

        if (now - last < guard) {
            output?.appendLine('Another VS Code window already played the reminder; skipping this one.');
            return false;
        }

        void context.globalState.update(LAST_FIRE_KEY, now);
        try {
            fs.mkdirSync(path.dirname(lockFilePath()), { recursive: true });
            fs.writeFileSync(lockFilePath(), String(now));
        } catch {
            // the lock file is a backstop only, globalState already covers the common case
        }
        return true;
    };

    const onFire = () => {
        timer = undefined;
        if (!isEnabled()) {
            nextAt = undefined;
            updateStatusBar();
            return;
        }
        if (pausedUntil > Date.now()) {
            scheduleNext(intervalMs());
            return;
        }
        if (!vscode.window.state.focused) {
            output?.appendLine('Window is not focused, skipping this reminder.');
            scheduleNext(intervalMs());
            return;
        }
        if (!claimFire()) {
            scheduleNext(intervalMs());
            return;
        }
        void remind();
        scheduleNext(intervalMs());
    };

    const remind = async () => {
        void playSound();
        if (!(getConfig().get<boolean>('showNotifications') ?? true)) {
            return;
        }
        const snooze = 'أجّل ١٠ دقايق';
        const off = 'بطّل لحد بكرة';
        const pick = await vscode.window.showInformationMessage('قوم اعملك كوبايه شاي ☕', snooze, off);
        if (pick === snooze) {
            scheduleNext(SNOOZE_MINUTES * 60 * 1000);
            vscode.window.setStatusBarMessage(`☕ تمام، هفكرك تاني بعد ${SNOOZE_MINUTES} دقايق`, 4000);
        } else if (pick === off) {
            pauseUntilTomorrow();
        }
    };

    const pauseUntilTomorrow = () => {
        // "until tomorrow" = the next 9:00 local time that is at least 6 hours away
        const now = new Date();
        const target = new Date(now);
        target.setHours(9, 0, 0, 0);
        if (target.getTime() - now.getTime() < 6 * HOUR_MS) {
            target.setDate(target.getDate() + 1);
        }
        pausedUntil = target.getTime();
        scheduleNext(intervalMs());
        vscode.window.setStatusBarMessage('☕ تمام، مش هفكرك غير بكرة الصبح', 5000);
    };

    const resume = () => {
        pausedUntil = 0;
        scheduleNext(intervalMs());
    };

    // ====== Status bar ======
    const formatRemaining = (ms: number) => {
        const totalSeconds = Math.max(0, Math.round(ms / 1000));
        const hours = Math.floor(totalSeconds / 3600);
        const minutes = Math.floor((totalSeconds % 3600) / 60);
        const seconds = totalSeconds % 60;
        if (hours > 0) {
            return `${hours}h ${minutes}m`;
        }
        if (minutes > 0) {
            return `${minutes}m`;
        }
        return `${seconds}s`;
    };

    const updateStatusBar = () => {
        if (!statusBar) {
            return;
        }
        if (!isEnabled()) {
            statusBar.text = '$(bell-slash) شاي';
            statusBar.tooltip = 'Shai Reminder is turned off. Click to turn it back on.';
            return;
        }
        if (pausedUntil > Date.now()) {
            statusBar.text = `$(debug-pause) ${formatRemaining(pausedUntil - Date.now())}`;
            statusBar.tooltip = 'Shai Reminder is paused. Click for options.';
            return;
        }
        if (!nextAt) {
            statusBar.text = '$(coffee) شاي';
            statusBar.tooltip = 'Shai Reminder. Click for options.';
            return;
        }
        statusBar.text = `$(coffee) ${formatRemaining(nextAt - Date.now())}`;
        statusBar.tooltip = `Next shai in ${formatRemaining(nextAt - Date.now())}. Click for options.`;
    };

    statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
    statusBar.command = 'shai-reminder.menu';
    statusBar.name = 'Shai Reminder';
    statusBar.show();
    updateStatusBar();

    ticker = setInterval(updateStatusBar, 1000);

    // ====== Commands ======
    const playNowCmd = vscode.commands.registerCommand('shai-reminder.playNow', () => {
        vscode.window.showInformationMessage('يكلاني واحد شاي ☕');
        void playSound();
    });

    const menuCmd = vscode.commands.registerCommand('shai-reminder.menu', async () => {
        const items: Array<vscode.QuickPickItem & { run: () => void }> = [];

        if (!isEnabled()) {
            items.push({ label: '$(check) شغّل التذكير', description: 'turn reminders back on', run: () => void setEnabled(true) });
        } else {
            items.push({ label: '$(play) شرب شاي دلوقتي', description: 'play the sound now', run: () => {
                vscode.window.showInformationMessage('يكلاني واحد شاي ☕');
                void playSound();
            } });
            if (pausedUntil > Date.now()) {
                items.push({ label: '$(watch) رجّع العدّاد', description: `resume now (paused for ${formatRemaining(pausedUntil - Date.now())})`, run: resume });
            } else {
                items.push({ label: '$(debug-pause) استنى ساعة', description: 'pause reminders for one hour', run: () => {
                    pausedUntil = Date.now() + HOUR_MS;
                    scheduleNext(intervalMs());
                } });
            }
        }
        items.push({ label: '$(gear) الإعدادات', description: 'open the extension settings', run: () => void vscode.commands.executeCommand('workbench.action.openSettings', '@ext:SherifHamdy.wa7ed-shai') });

        const pick = await vscode.window.showQuickPick(items, { placeHolder: 'Shai Reminder' });
        pick?.run();
    });

    const setEnabled = async (value: boolean) => {
        await getConfig().update('enabled', value, vscode.ConfigurationTarget.Global);
        if (value) {
            resume();
        }
    };

    const intervalCmd = vscode.commands.registerCommand('shai-reminder.setInterval', async () => {
        const current = getConfig().get<number>('intervalMinutes') ?? 30;
        const input = await vscode.window.showInputBox({
            prompt: 'Enter reminder interval in minutes',
            value: current.toString(),
            validateInput: (value) => {
                const num = parseInt(value, 10);
                if (isNaN(num) || num < 30 || num > 4 * 60) {
                    return 'معاك من 30 دقيقة لحد 240 دقيقة (4 ساعات)';
                }
                return null;
            },
        });

        if (input) {
            const minutes = parseInt(input, 10);
            await getConfig().update('intervalMinutes', minutes, vscode.ConfigurationTarget.Global);
            vscode.window.showInformationMessage(` كل ${minutes} دقيقة هيفكرك تشرب شاي ☕`);
        }
    });

    const settingsCmd = vscode.commands.registerCommand('shai-reminder.openSettings', async () => {
        await vscode.commands.executeCommand('workbench.action.openSettings', '@ext:SherifHamdy.wa7ed-shai');
    });

    const customSoundCmd = vscode.commands.registerCommand('shai-reminder.chooseCustomSound', async () => {
        const uri = await vscode.window.showOpenDialog({
            canSelectMany: false,
            openLabel: 'Choose Custom Sound',
            filters: {
                'Audio Files': ['wav', 'mp3'],
            },
        });

        if (uri && uri[0]) {
            await getConfig().update('customSoundPath', uri[0].fsPath, vscode.ConfigurationTarget.Global);
            vscode.window.showInformationMessage(' اسمع الصوت جديد هيفكرك دلوقتي');
            void playSound();
        }
    });

    // ====== Wiring ======
    context.subscriptions.push(
        playNowCmd,
        menuCmd,
        intervalCmd,
        settingsCmd,
        customSoundCmd,
        statusBar,
        vscode.workspace.onDidChangeConfiguration(e => {
            if (e.affectsConfiguration('shaiReminder.enabled') && !isEnabled()) {
                clearTimer();
                nextAt = undefined;
                pausedUntil = 0;
                updateStatusBar();
                return;
            }
            if (e.affectsConfiguration('shaiReminder')) {
                if (isEnabled()) {
                    scheduleNext(intervalMs());
                } else {
                    updateStatusBar();
                }
            }
        }),
        vscode.window.onDidChangeWindowState(state => {
            if (state.focused && isEnabled() && pausedUntil < Date.now()) {
                // restart the countdown when the user comes back to the window
                scheduleNext(intervalMs());
            }
        }),
        { dispose: () => {
            clearTimer();
            if (ticker) {
                clearInterval(ticker);
            }
        } },
    );

    if (isEnabled()) {
        scheduleNext(intervalMs());
    }
}

export function deactivate() {
    if (timer) {
        clearTimeout(timer);
        timer = undefined;
    }
    if (ticker) {
        clearInterval(ticker);
        ticker = undefined;
    }
    nextAt = undefined;
}
