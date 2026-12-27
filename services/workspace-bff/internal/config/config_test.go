package config

import "testing"

func TestLoad(t *testing.T) {
	valid := map[string]string{
		"PUBLIC_ORIGIN": "https://workspace.test", "REGISTRY_FILE": "registry.json",
		"CHAT_API_URL": "http://chat-api:8080", "DRIVE_API_URL": "http://drive-api:8080",
		"TASK_API_URL": "http://task-api:8080", "UPSTREAM_TIMEOUT": "", "DASHBOARD_TIMEOUT": "", "SITE_MODULES": "",
	}
	load := func(name, value string) error {
		for k, v := range valid {
			t.Setenv(k, v)
		}
		if name != "" {
			t.Setenv(name, value)
		}
		_, err := Load()
		return err
	}
	if err := load("", ""); err != nil {
		t.Fatal(err)
	}
	for _, bad := range [][2]string{
		{"PUBLIC_ORIGIN", ""}, {"PUBLIC_ORIGIN", "*"}, {"PUBLIC_ORIGIN", "https://workspace.test/"},
		{"REGISTRY_FILE", ""}, {"CHAT_API_URL", ""}, {"DRIVE_API_URL", "file:///etc/passwd"},
		{"TASK_API_URL", "http://user:pass@task-api"}, {"TASK_API_URL", "http://task-api/path"},
		{"UPSTREAM_TIMEOUT", "0s"}, {"UPSTREAM_TIMEOUT", "1h"}, {"DASHBOARD_TIMEOUT", "soon"},
		{"SITE_MODULES", "drive,"}, {"SITE_MODULES", "unknown"},
	} {
		if load(bad[0], bad[1]) == nil {
			t.Errorf("accepted %s=%q", bad[0], bad[1])
		}
	}
}
