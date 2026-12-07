using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net.Sockets;
using System.Threading;
using System.Windows.Forms;

namespace EncarteCescomLauncher
{
    static class Program
    {
        private static Process _viteProcess;
        private static Process _rembgProcess;
        private static NotifyIcon _trayIcon;
        private static string _projectDir;
        private const int AppPort = 8080;
        private const int RembgPort = 7123;

        [STAThread]
        static void Main()
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            _projectDir = ResolveProjectDirectory();
            if (_projectDir == null)
            {
                MessageBox.Show(
                    "Pasta do projeto não encontrada (package.json / vite não localizado).\n" +
                    "Coloque o executável na pasta do projeto ou mantenha o projeto em:\n" +
                    @"C:\Users\JOAO_VITOR\Documents\projetos\validade",
                    "Encarte Cescom",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error
                );
                return;
            }

            if (!IsPortOpen("127.0.0.1", RembgPort))
            {
                StartRembgServer(_projectDir);
            }

            if (!IsPortOpen("127.0.0.1", AppPort))
            {
                StartViteServer(_projectDir);
            }

            Form splash = ShowSplash();
            bool ready = WaitForPort("127.0.0.1", AppPort, 30000);
            splash.Close();
            splash.Dispose();

            if (!ready)
            {
                StopServers();
                MessageBox.Show(
                    "O servidor local não respondeu na porta 8080 dentro de 30 segundos.\n" +
                    "Verifique se o Node.js está instalado e tente novamente.",
                    "Encarte Cescom",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Warning
                );
                return;
            }

            SetupTrayIcon();
            OpenAppWindow("http://127.0.0.1:" + AppPort + "/encarte-semanal");

            Application.Run();
        }

        private static string ResolveProjectDirectory()
        {
            string exeDir = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
            string[] candidates = new[]
            {
                exeDir,
                Path.GetFullPath(Path.Combine(exeDir, "..")),
                @"C:\Users\JOAO_VITOR\Documents\projetos\validade"
            };

            foreach (string dir in candidates)
            {
                if (File.Exists(Path.Combine(dir, "package.json")) &&
                    File.Exists(Path.Combine(dir, "node_modules", "vite", "bin", "vite.js")))
                {
                    return dir;
                }
            }
            return null;
        }

        private static void StartRembgServer(string projectDir)
        {
            string scriptPath = Path.Combine(projectDir, "scripts", "rembg_server.py");
            if (!File.Exists(scriptPath)) return;

            try
            {
                var psi = new ProcessStartInfo
                {
                    FileName = "python",
                    Arguments = "\"" + scriptPath + "\"",
                    WorkingDirectory = projectDir,
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    WindowStyle = ProcessWindowStyle.Hidden
                };
                _rembgProcess = Process.Start(psi);
            }
            catch
            {
                // Continua mesmo se o Python não estiver no PATH
            }
        }

        private static void StartViteServer(string projectDir)
        {
            string viteJs = Path.Combine(projectDir, "node_modules", "vite", "bin", "vite.js");
            var psi = new ProcessStartInfo
            {
                FileName = "node",
                Arguments = "\"" + viteJs + "\" dev --port " + AppPort + " --host 127.0.0.1",
                WorkingDirectory = projectDir,
                UseShellExecute = false,
                CreateNoWindow = true,
                WindowStyle = ProcessWindowStyle.Hidden
            };
            _viteProcess = Process.Start(psi);
        }

        private static Form ShowSplash()
        {
            var form = new Form
            {
                Text = "Encarte Cescom",
                FormBorderStyle = FormBorderStyle.FixedDialog,
                StartPosition = FormStartPosition.CenterScreen,
                Width = 340,
                Height = 110,
                MaximizeBox = false,
                MinimizeBox = false,
                ControlBox = false,
                BackColor = Color.FromArgb(24, 24, 27),
                ForeColor = Color.White,
                TopMost = true
            };
            var label = new Label
            {
                Text = "Iniciando Encarte Cescom e IA de Recorte...\nAguarde alguns segundos.",
                Dock = DockStyle.Fill,
                TextAlign = ContentAlignment.MiddleCenter,
                Font = new Font("Segoe UI", 10f, FontStyle.Bold)
            };
            form.Controls.Add(label);
            form.Show();
            Application.DoEvents();
            return form;
        }

        private static void SetupTrayIcon()
        {
            var menu = new ContextMenuStrip();
            menu.Items.Add("Abrir Encarte Semanal", null, delegate { OpenAppWindow("http://127.0.0.1:" + AppPort + "/encarte-semanal"); });
            menu.Items.Add("Abrir Painel Principal", null, delegate { OpenAppWindow("http://127.0.0.1:" + AppPort + "/"); });
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("Sair e encerrar servidores", null, delegate { ExitApp(); });

            _trayIcon = new NotifyIcon
            {
                Icon = SystemIcons.Application,
                Text = "Encarte Cescom (Rodando em localhost:" + AppPort + ")",
                ContextMenuStrip = menu,
                Visible = true
            };
            _trayIcon.DoubleClick += delegate { OpenAppWindow("http://127.0.0.1:" + AppPort + "/encarte-semanal"); };
        }

        private static void OpenAppWindow(string url)
        {
            string[] browsers = new[]
            {
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), @"Microsoft\Edge\Application\msedge.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), @"Microsoft\Edge\Application\msedge.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), @"Google\Chrome\Application\chrome.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), @"Google\Chrome\Application\chrome.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"Google\Chrome\Application\chrome.exe")
            };

            foreach (string browser in browsers)
            {
                if (File.Exists(browser))
                {
                    Process.Start(new ProcessStartInfo
                    {
                        FileName = browser,
                        Arguments = "--app=\"" + url + "\"",
                        UseShellExecute = true
                    });
                    return;
                }
            }

            Process.Start(new ProcessStartInfo { FileName = url, UseShellExecute = true });
        }

        private static bool IsPortOpen(string host, int port)
        {
            try
            {
                using (var client = new TcpClient())
                {
                    var result = client.BeginConnect(host, port, null, null);
                    bool success = result.AsyncWaitHandle.WaitOne(TimeSpan.FromMilliseconds(250));
                    if (!success) return false;
                    client.EndConnect(result);
                    return true;
                }
            }
            catch
            {
                return false;
            }
        }

        private static bool WaitForPort(string host, int port, int timeoutMs)
        {
            var sw = Stopwatch.StartNew();
            while (sw.ElapsedMilliseconds < timeoutMs)
            {
                if (IsPortOpen(host, port)) return true;
                Thread.Sleep(250);
                Application.DoEvents();
            }
            return false;
        }

        private static void StopServers()
        {
            KillProcessTree(_viteProcess);
            KillProcessTree(_rembgProcess);
        }

        private static void KillProcessTree(Process proc)
        {
            if (proc == null) return;
            try
            {
                if (!proc.HasExited)
                {
                    Process.Start(new ProcessStartInfo
                    {
                        FileName = "taskkill",
                        Arguments = "/PID " + proc.Id + " /T /F",
                        UseShellExecute = false,
                        CreateNoWindow = true
                    }).WaitForExit(3000);
                }
            }
            catch
            {
                // ignore
            }
        }

        private static void ExitApp()
        {
            if (_trayIcon != null)
            {
                _trayIcon.Visible = false;
                _trayIcon.Dispose();
            }
            StopServers();
            Application.Exit();
        }
    }
}
