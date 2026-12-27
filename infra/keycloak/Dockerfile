# TEST IDENTITY PROVIDER with demo users. Data is lost when the container is removed.
FROM quay.io/keycloak/keycloak:26.8.4
ENV KC_DB=dev-file KC_HEALTH_ENABLED=true
RUN /opt/keycloak/bin/kc.sh build
COPY realm.json /opt/keycloak/data/import/realm.json
CMD ["start", "--optimized", "--import-realm"]
