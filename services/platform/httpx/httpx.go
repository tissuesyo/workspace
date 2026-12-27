// Package httpx holds the HTTP behaviour every service shares: error envelope, strict JSON
// input, request IDs, safe logging and server lifecycle.
package httpx

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"mime"
	"net"
	"net/http"
	"os"
	"os/signal"
	"regexp"
	"syscall"
	"time"

	"github.com/go-chi/chi/v5"
)

// MaxBody is the request body limit from API_CONTRACT.md.
const MaxBody = 32 << 10

const RequestIDHeader = "X-Request-ID"

type requestIDKey struct{}

var validRequestID = regexp.MustCompile(`^[A-Za-z0-9-]{8,64}$`)

// RequestID returns the ID that RequestIDs stored for this request.
func RequestID(ctx context.Context) string {
	id, _ := ctx.Value(requestIDKey{}).(string)
	return id
}

// RequestIDs assigns a request ID. Only internal services set trustIncoming; the BFF always
// creates its own ID so that a browser cannot choose what appears in the logs.
func RequestIDs(trustIncoming bool) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			id := r.Header.Get(RequestIDHeader)
			if !trustIncoming || !validRequestID.MatchString(id) {
				id = rand.Text()
			}
			w.Header().Set(RequestIDHeader, id)
			next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), requestIDKey{}, id)))
		})
	}
}

func WriteJSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(body); err != nil {
		slog.Warn("response was not fully written")
	}
}

// Error is a public error. Its message is safe to show; causes belong in the log only.
type Error struct {
	Status  int
	Code    string
	Message string
}

func (e Error) Error() string { return e.Code }

var (
	ErrInvalid      = Error{http.StatusBadRequest, "INVALID_REQUEST", "The request is invalid"}
	ErrAuthRequired = Error{http.StatusUnauthorized, "AUTH_REQUIRED", "Sign in to continue"}
	ErrForbidden    = Error{http.StatusForbidden, "FORBIDDEN", "Access denied"}
	ErrCSRF         = Error{http.StatusForbidden, "CSRF_FAILED", "The request was not accepted"}
	ErrNotFound     = Error{http.StatusNotFound, "NOT_FOUND", "Not found"}
	ErrConflict     = Error{http.StatusConflict, "CONFLICT", "The demo limit of 100 items is reached"}
	ErrTooLarge     = Error{http.StatusRequestEntityTooLarge, "PAYLOAD_TOO_LARGE", "The request is too large"}
	ErrInternal     = Error{http.StatusInternalServerError, "INTERNAL", "Something went wrong"}
	ErrUpstream     = Error{http.StatusBadGateway, "UPSTREAM_ERROR", "The service is unavailable"}
	ErrUnavailable  = Error{http.StatusServiceUnavailable, "UNAVAILABLE", "The service is not ready"}
	ErrTimeout      = Error{http.StatusGatewayTimeout, "UPSTREAM_TIMEOUT", "The service took too long"}
)

// WriteError sends the error envelope. An error that is not an Error becomes a plain 500.
func WriteError(w http.ResponseWriter, r *http.Request, err error) {
	var public Error
	if !errors.As(err, &public) {
		slog.Error("unexpected error", "requestId", RequestID(r.Context()), "error", err)
		public = ErrInternal
	}
	WriteJSON(w, public.Status, map[string]any{"error": map[string]string{
		"code": public.Code, "message": public.Message, "requestId": RequestID(r.Context()),
	}})
}

// DecodeJSON reads exactly one JSON object with known fields only.
func DecodeJSON(w http.ResponseWriter, r *http.Request, into any) error {
	mediaType, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || mediaType != "application/json" {
		return ErrInvalid
	}
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, MaxBody))
	decoder.DisallowUnknownFields()
	err = decoder.Decode(into)
	if err == nil {
		if _, err = decoder.Token(); errors.Is(err, io.EOF) {
			return nil
		}
	}
	var tooLarge *http.MaxBytesError
	if errors.As(err, &tooLarge) {
		return ErrTooLarge
	}
	return ErrInvalid
}

type statusWriter struct {
	http.ResponseWriter
	status int
}

func (w *statusWriter) WriteHeader(status int) {
	if w.status == 0 {
		w.status = status
	}
	w.ResponseWriter.WriteHeader(status)
}

func (w *statusWriter) Write(body []byte) (int, error) {
	if w.status == 0 {
		w.status = http.StatusOK
	}
	return w.ResponseWriter.Write(body)
}

func (w *statusWriter) Unwrap() http.ResponseWriter { return w.ResponseWriter }

// Log records method, route pattern, status and duration. It never records the raw path, query,
// headers or body, which may contain private data.
func Log(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		sw := &statusWriter{ResponseWriter: w}
		defer func() {
			if cause := recover(); cause != nil {
				if cause == http.ErrAbortHandler {
					panic(cause)
				}
				slog.Error("handler panicked", "requestId", RequestID(r.Context()))
				if sw.status == 0 {
					WriteError(sw, r, ErrInternal)
				}
			}
			route := "unmatched"
			if rc := chi.RouteContext(r.Context()); rc != nil && rc.RoutePattern() != "" {
				route = rc.RoutePattern()
			}
			slog.Info("request", "requestId", RequestID(r.Context()), "method", r.Method,
				"route", route, "status", sw.status, "ms", float64(time.Since(start).Microseconds())/1000)
		}()
		next.ServeHTTP(sw, r)
	})
}

// NewRouter returns a router with the shared middleware, health routes and JSON 404 responses.
// ready reports whether the dependencies that every request needs are available.
func NewRouter(trustRequestID bool, ready func(context.Context) error) *chi.Mux {
	router := chi.NewRouter()
	router.Use(RequestIDs(trustRequestID), Log)
	notFound := func(w http.ResponseWriter, r *http.Request) { WriteError(w, r, ErrNotFound) }
	router.NotFound(notFound)
	router.MethodNotAllowed(notFound)
	ok := func(w http.ResponseWriter, _ *http.Request) {
		WriteJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	}
	router.Get("/healthz", ok)
	router.Get("/readyz", func(w http.ResponseWriter, r *http.Request) {
		if err := ready(r.Context()); err != nil {
			slog.Warn("not ready", "reason", err.Error())
			WriteError(w, r, ErrUnavailable)
			return
		}
		ok(w, r)
	})
	return router
}

// Main runs a service, or probes a running one when the first argument is "health".
func Main(name string, build func() (http.Handler, error)) {
	slog.SetDefault(slog.New(slog.NewJSONHandler(os.Stdout, nil)).With("service", name))
	addr := os.Getenv("LISTEN_ADDR")
	if addr == "" {
		addr = "127.0.0.1:8080"
	}
	if len(os.Args) > 1 && os.Args[1] == "health" {
		os.Exit(probe(addr))
	}
	handler, err := build()
	if err != nil {
		slog.Error("refusing to start", "reason", err.Error())
		os.Exit(1)
	}
	if err := serve(addr, handler); err != nil {
		slog.Error("server stopped", "reason", err.Error())
		os.Exit(1)
	}
}

func probe(addr string) int {
	client := http.Client{Timeout: 3 * time.Second}
	response, err := client.Get("http://" + addr + "/readyz")
	if err != nil {
		return 1
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return 1
	}
	return 0
}

func serve(addr string, handler http.Handler) error {
	listener, err := net.Listen("tcp", addr)
	if err != nil {
		return errors.New("cannot listen on LISTEN_ADDR")
	}
	server := &http.Server{
		Handler:           handler,
		ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 10 * time.Second,
		WriteTimeout: 15 * time.Second, IdleTimeout: 60 * time.Second,
		MaxHeaderBytes: 16 << 10,
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	failed := make(chan error, 1)
	go func() { failed <- server.Serve(listener) }()
	slog.Info("listening", "addr", listener.Addr().String())
	select {
	case err := <-failed:
		return err
	case <-ctx.Done():
		shutdown, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		return server.Shutdown(shutdown)
	}
}
