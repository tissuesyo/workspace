// Package config reads and checks the environment. A missing or odd value stops the service.
package config

import (
	"fmt"
	"net/url"
	"os"
	"slices"
	"strings"
	"time"
)

// Domains lists the domain APIs. The module ID, role and API prefix share the same name.
var Domains = []string{"chat", "drive", "task"}

type Config struct {
	PublicOrigin string
	RegistryFile string
	Upstreams    map[string]*url.URL
	// Modules limits a separate site to some modules. Empty means every module in the registry.
	Modules          []string
	UpstreamTimeout  time.Duration
	DashboardTimeout time.Duration
}

// Offers reports whether this site shows the module.
func (c Config) Offers(module string) bool {
	return len(c.Modules) == 0 || slices.Contains(c.Modules, module)
}

func origin(raw string) (*url.URL, error) {
	u, err := url.Parse(raw)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" ||
		u.Scheme+"://"+u.Host != raw {
		return nil, fmt.Errorf("must be an origin such as http://host:port")
	}
	return u, nil
}

func duration(name string, fallback time.Duration) (time.Duration, error) {
	raw := os.Getenv(name)
	if raw == "" {
		return fallback, nil
	}
	d, err := time.ParseDuration(raw)
	if err != nil || d < 50*time.Millisecond || d > 10*time.Second {
		return 0, fmt.Errorf("%s must be between 50ms and 10s", name)
	}
	return d, nil
}

func Load() (Config, error) {
	c := Config{
		PublicOrigin: os.Getenv("PUBLIC_ORIGIN"),
		RegistryFile: os.Getenv("REGISTRY_FILE"),
		Upstreams:    map[string]*url.URL{},
	}
	if _, err := origin(c.PublicOrigin); err != nil {
		return c, fmt.Errorf("PUBLIC_ORIGIN %w", err)
	}
	if c.RegistryFile == "" {
		return c, fmt.Errorf("REGISTRY_FILE is required")
	}
	if raw := os.Getenv("SITE_MODULES"); raw != "" {
		c.Modules = strings.Split(raw, ",")
		for _, module := range c.Modules {
			if !slices.Contains(Domains, module) {
				return c, fmt.Errorf("SITE_MODULES has an unknown module")
			}
		}
	}
	for domain, name := range map[string]string{
		"chat": "CHAT_API_URL", "drive": "DRIVE_API_URL", "task": "TASK_API_URL",
	} {
		if !c.Offers(domain) {
			continue
		}
		u, err := origin(os.Getenv(name))
		if err != nil {
			return c, fmt.Errorf("%s %w", name, err)
		}
		c.Upstreams[domain] = u
	}
	var err error
	if c.UpstreamTimeout, err = duration("UPSTREAM_TIMEOUT", 3*time.Second); err != nil {
		return c, err
	}
	c.DashboardTimeout, err = duration("DASHBOARD_TIMEOUT", 1500*time.Millisecond)
	return c, err
}
