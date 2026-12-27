// Package fixture holds the fixed IDs of the test users. The Phase 3 Keycloak realm must import
// users with exactly these IDs, so that token subjects match the owners of the sample data.
package fixture

const (
	AliceID = "a11ce000-0000-4000-8000-000000000001"
	BobID   = "b0b00000-0000-4000-8000-000000000002"
	CarolID = "ca201000-0000-4000-8000-000000000003"
)
