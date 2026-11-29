param(
    [int]$Port = 8080
)

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path

Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading;

public class SimpleHttpServer {
    private readonly string _root;
    private readonly int _port;
    private TcpListener _listenerV4;
    private TcpListener _listenerV6;
    private volatile bool _running;

    private static readonly Dictionary<string, string> MimeTypes = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase) {
        { ".html",  "text/html; charset=utf-8" },
        { ".css",   "text/css; charset=utf-8" },
        { ".js",    "text/javascript; charset=utf-8" },
        { ".mjs",   "text/javascript; charset=utf-8" },
        { ".json",  "application/json; charset=utf-8" },
        { ".glb",   "model/gltf-binary" },
        { ".gltf",  "model/gltf+json" },
        { ".webp",  "image/webp" },
        { ".png",   "image/png" },
        { ".jpg",   "image/jpeg" },
        { ".jpeg",  "image/jpeg" },
        { ".svg",   "image/svg+xml" },
        { ".ico",   "image/x-icon" },
        { ".woff2", "font/woff2" }
    };

    public SimpleHttpServer(string root, int port) {
        _root = Path.GetFullPath(root);
        _port = port;
    }

    public void StartBlocking() {
        _running = true;
        _listenerV4 = new TcpListener(IPAddress.Loopback, _port);
        _listenerV4.Start();

        try {
            _listenerV6 = new TcpListener(IPAddress.IPv6Loopback, _port);
            _listenerV6.Start();
            Thread v6Thread = new Thread(() => AcceptLoop(_listenerV6)) { IsBackground = true };
            v6Thread.Start();
        } catch { }

        Console.WriteLine("=====================================================");
        Console.WriteLine("  Citroen Ami 3D Showcase - Serveur Local Actif");
        Console.WriteLine("  URL     : http://localhost:" + _port + "/");
        Console.WriteLine("  Dossier : " + _root);
        Console.WriteLine("=====================================================");

        AcceptLoop(_listenerV4);
    }

    private void AcceptLoop(TcpListener listener) {
        while (_running) {
            try {
                TcpClient client = listener.AcceptTcpClient();
                ThreadPool.QueueUserWorkItem(HandleClient, client);
            } catch {
                if (!_running) break;
            }
        }
    }

    private void HandleClient(object state) {
        using (TcpClient client = (TcpClient)state)
        using (NetworkStream stream = client.GetStream()) {
            client.ReceiveTimeout = 5000;
            client.SendTimeout = 15000;
            try {
                StreamReader reader = new StreamReader(stream, Encoding.ASCII, false, 4096, true);
                string requestLine = reader.ReadLine();
                if (string.IsNullOrEmpty(requestLine)) return;

                string line;
                while (!string.IsNullOrEmpty(line = reader.ReadLine())) { }

                string[] parts = requestLine.Split(' ');
                if (parts.Length < 2) return;
                string method = parts[0].ToUpperInvariant();
                string rawUrl = parts[1];
                int qIdx = rawUrl.IndexOf('?');
                if (qIdx >= 0) rawUrl = rawUrl.Substring(0, qIdx);

                string relPath = Uri.UnescapeDataString(rawUrl.TrimStart('/'));
                if (string.IsNullOrWhiteSpace(relPath)) relPath = "index.html";

                string fullPath = Path.GetFullPath(Path.Combine(_root, relPath.Replace('/', Path.DirectorySeparatorChar)));
                if (!fullPath.StartsWith(_root, StringComparison.OrdinalIgnoreCase)) {
                    WriteText(stream, "403 Forbidden", "Forbidden");
                    return;
                }

                if (File.Exists(fullPath)) {
                    string ext = Path.GetExtension(fullPath);
                    string mime;
                    if (!MimeTypes.TryGetValue(ext, out mime)) mime = "application/octet-stream";
                    byte[] body = File.ReadAllBytes(fullPath);
                    string headers =
                        "HTTP/1.1 200 OK\r\n" +
                        "Content-Type: " + mime + "\r\n" +
                        "Content-Length: " + body.Length + "\r\n" +
                        "Access-Control-Allow-Origin: *\r\n" +
                        "Cache-Control: no-cache\r\n" +
                        "Connection: close\r\n\r\n";
                    byte[] headerBytes = Encoding.ASCII.GetBytes(headers);
                    stream.Write(headerBytes, 0, headerBytes.Length);
                    if (method != "HEAD") {
                        stream.Write(body, 0, body.Length);
                    }
                    stream.Flush();
                } else {
                    WriteText(stream, "404 Not Found", "Not Found: " + relPath);
                }
            } catch { }
        }
    }

    private void WriteText(NetworkStream stream, string status, string text) {
        byte[] body = Encoding.UTF8.GetBytes(text);
        string headers =
            "HTTP/1.1 " + status + "\r\n" +
            "Content-Type: text/plain; charset=utf-8\r\n" +
            "Content-Length: " + body.Length + "\r\n" +
            "Connection: close\r\n\r\n";
        byte[] h = Encoding.ASCII.GetBytes(headers);
        stream.Write(h, 0, h.Length);
        stream.Write(body, 0, body.Length);
        stream.Flush();
    }
}
"@

$Server = New-Object SimpleHttpServer($Root, $Port)
$Server.StartBlocking()
