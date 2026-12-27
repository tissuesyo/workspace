// Package store keeps sign-in transactions and sessions in Redis. Keys hold only a hash of the
// cookie value, so reading Redis keys does not reveal a usable cookie.
package store

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"time"

	"github.com/redis/go-redis/v9"
)

// ErrNotFound means the record does not exist. Any other error means Redis did not answer.
var ErrNotFound = errors.New("not found")

const transactionTTL = 5 * time.Minute

type Transaction struct {
	State, Nonce, Verifier, ReturnTo string
}

type Session struct {
	Subject, Name string
	Roles         []string
	CSRFToken     string
	AccessToken   string
	RefreshToken  string
	AccessExpiry  time.Time
	// Deadline is the absolute end of the session. Activity never moves it.
	Deadline time.Time
}

// Store belongs to one site. The prefix keeps a cookie of one site useless at another, even when
// both use the same Redis.
type Store struct {
	redis  *redis.Client
	prefix string
}

func New(addr, password, prefix string) *Store {
	return &Store{prefix: prefix, redis: redis.NewClient(&redis.Options{
		Addr: addr, Password: password, MaxRetries: 1, ContextTimeoutEnabled: true,
		DialTimeout: time.Second, ReadTimeout: time.Second, WriteTimeout: time.Second,
	})}
}

func (s *Store) Ping(ctx context.Context) error {
	if s.redis.Ping(ctx).Err() != nil {
		return errors.New("session store is not available")
	}
	return nil
}

func (s *Store) name(kind, id string) string {
	sum := sha256.Sum256([]byte(id))
	return s.prefix + ":" + kind + ":" + base64.RawURLEncoding.EncodeToString(sum[:])
}

func decode[T any](raw []byte, err error) (T, error) {
	var value T
	if errors.Is(err, redis.Nil) {
		return value, ErrNotFound
	}
	if err != nil {
		return value, err
	}
	return value, json.Unmarshal(raw, &value)
}

func (s *Store) SaveTransaction(ctx context.Context, id string, t Transaction) error {
	raw, err := json.Marshal(t)
	if err != nil {
		return err
	}
	return s.redis.Set(ctx, s.name("login", id), raw, transactionTTL).Err()
}

// TakeTransaction reads and deletes in one step, so a transaction works only once.
func (s *Store) TakeTransaction(ctx context.Context, id string) (Transaction, error) {
	return decode[Transaction](s.redis.GetDel(ctx, s.name("login", id)).Bytes())
}

func ttl(value Session, idle time.Duration) time.Duration {
	return min(idle, time.Until(value.Deadline))
}

func (s *Store) CreateSession(ctx context.Context, id string, value Session, idle time.Duration) error {
	raw, err := json.Marshal(value)
	if err != nil {
		return err
	}
	return s.redis.Set(ctx, s.name("session", id), raw, ttl(value, idle)).Err()
}

// UpdateSession never creates a session, so a refresh cannot bring back one that was signed out.
func (s *Store) UpdateSession(ctx context.Context, id string, value Session, idle time.Duration) error {
	left := ttl(value, idle)
	if left <= 0 {
		return ErrNotFound
	}
	raw, err := json.Marshal(value)
	if err != nil {
		return err
	}
	updated, err := s.redis.SetXX(ctx, s.name("session", id), raw, left).Result()
	if err == nil && !updated {
		return ErrNotFound
	}
	return err
}

// ReadSession returns a live session and restarts its idle time.
func (s *Store) ReadSession(ctx context.Context, id string, idle time.Duration) (Session, error) {
	value, err := decode[Session](s.redis.Get(ctx, s.name("session", id)).Bytes())
	if err != nil {
		return value, err
	}
	left := ttl(value, idle)
	if left <= 0 {
		return Session{}, ErrNotFound
	}
	return value, s.redis.PExpire(ctx, s.name("session", id), left).Err()
}

// DeleteSession also deletes the exchanged tokens of the session.
func (s *Store) DeleteSession(ctx context.Context, id string) error {
	return s.redis.Del(ctx, s.name("session", id), s.name("tokens", id)).Err()
}

// Token is an exchanged access token for one API and scope.
type Token struct {
	Value  string
	Expiry time.Time
}

func (s *Store) ReadToken(ctx context.Context, id, scope string) (Token, error) {
	return decode[Token](s.redis.HGet(ctx, s.name("tokens", id), scope).Bytes())
}

// A token is stored only while its session exists, so a slow exchange cannot leave one behind
// after sign-out.
var saveToken = redis.NewScript(`if redis.call("EXISTS", KEYS[1]) == 0 then return 0 end
redis.call("HSET", KEYS[2], ARGV[1], ARGV[2])
redis.call("PEXPIREAT", KEYS[2], ARGV[3])
return 1`)

func (s *Store) SaveToken(ctx context.Context, id, scope string, token Token) error {
	raw, err := json.Marshal(token)
	if err != nil {
		return err
	}
	keys := []string{s.name("session", id), s.name("tokens", id)}
	saved, err := saveToken.Run(ctx, s.redis, keys, scope, raw, token.Expiry.UnixMilli()).Int()
	if err == nil && saved == 0 {
		return ErrNotFound
	}
	return err
}

// ForgetTokens makes the next requests exchange again, for example after a refresh.
func (s *Store) ForgetTokens(ctx context.Context, id string) error {
	return s.redis.Del(ctx, s.name("tokens", id)).Err()
}

var unlock = redis.NewScript(`if redis.call("GET", KEYS[1]) == ARGV[1] then return redis.call("DEL", KEYS[1]) end return 0`)

// Lock lets one request do the work, such as "refresh", for a session. It returns nil when another
// request holds the lock.
func (s *Store) Lock(ctx context.Context, work, id string, hold time.Duration) (func(), error) {
	owner := rand.Text()
	locked, err := s.redis.SetNX(ctx, s.name(work, id), owner, hold).Result()
	if err != nil || !locked {
		return nil, err
	}
	return func() {
		ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), time.Second)
		defer cancel()
		unlock.Run(ctx, s.redis, []string{s.name(work, id)}, owner)
	}, nil
}
