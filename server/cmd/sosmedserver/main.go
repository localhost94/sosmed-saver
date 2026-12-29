package main

import (
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"syscall"
	"time"

	"github.com/localhost94/sosmed-saver/server/internal/extractor"
	"github.com/localhost94/sosmed-saver/server/internal/ota"
)

func envOrDefault(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

func envIntOrDefault(key string, fallback int) int {
	if v := os.Getenv(key); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n > 0 {
			return n
		}
	}
	return fallback
}

func withCORS(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization, expo-platform, expo-runtime-version, expo-protocol-version, expo-current-update-id")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func main() {
	logger := slog.New(slog.NewTextHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelInfo}))
	slog.SetDefault(logger)

	port := envOrDefault("PORT", "8090")
	publicURL := os.Getenv("PUBLIC_URL")
	dataDir := envOrDefault("DATA_DIR", "./data")
	otaAdminToken := os.Getenv("OTA_ADMIN_TOKEN")
	apiKey := os.Getenv("API_KEY")
	rateLimitRPM := envIntOrDefault("RATE_LIMIT_RPM", 30)

	otaStore, err := ota.NewStore(dataDir)
	if err != nil {
		slog.Error("gagal inisialisasi OTA store", "err", err)
		os.Exit(1)
	}

	otaHandler := ota.NewHandler(otaStore, publicURL, otaAdminToken)
	extractorService := extractor.NewService()
	extractorHandler := extractor.NewHandler(extractorService, rateLimitRPM, apiKey)

	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"status":  "ok",
			"service": "sosmedserver",
			"time":    time.Now().UTC().Format(time.RFC3339),
		})
	})

	// Expo OTA Updates v1 endpoints
	mux.HandleFunc("GET /ota/manifest", otaHandler.HandleManifest)
	mux.HandleFunc("GET /ota/assets", otaHandler.HandleAsset)
	mux.HandleFunc("POST /ota/publish", otaHandler.HandlePublish)
	mux.HandleFunc("GET /ota/status", otaHandler.HandleStatus)

	// Zero-dependency Media Extractor (Cobalt API v10 compatible)
	mux.HandleFunc("POST /api/resolve", extractorHandler.HandleResolve)
	mux.HandleFunc("POST /", extractorHandler.HandleResolve)

	srv := &http.Server{
		Addr:              ":" + port,
		Handler:           withCORS(mux),
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       60 * time.Second,
		WriteTimeout:      60 * time.Second,
		IdleTimeout:       120 * time.Second,
	}

	go func() {
		slog.Info("sosmedserver aktif (zero external dependencies)",
			"addr", srv.Addr,
			"dataDir", dataDir,
			"publicURL", publicURL,
			"rateLimitRPM", rateLimitRPM,
		)
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			slog.Error("server error", "err", err)
			os.Exit(1)
		}
	}()

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, syscall.SIGINT, syscall.SIGTERM)
	<-stop

	slog.Info("mematikan sosmedserver...")
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	_ = srv.Shutdown(ctx)
}
