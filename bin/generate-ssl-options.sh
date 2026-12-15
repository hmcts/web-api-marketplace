#!/usr/bin/env bash
# Self-signed key and certificate for local HTTPS only; they give consistency, not security.

localhost_ssl_folder="src/main/resources/localhost-ssl"

if [ ! -f "$localhost_ssl_folder"/localhost.key -o ! -f "$localhost_ssl_folder"/localhost.crt ]
then
  mkdir -p "$localhost_ssl_folder"

  if [[ $OSTYPE == "darwin"* ]]
  then
    openssl req \
      -nodes \
      -x509 \
      -newkey rsa:4096 \
      -keyout "$localhost_ssl_folder"/localhost.key \
      -out "$localhost_ssl_folder"/localhost.crt \
      -sha256 \
      -days 3650 \
      -subj "/C=GB/ST=A/L=B/O=C/OU=D/CN=E" \
      -extensions v3_new \
      -config <(cat /System/Library/OpenSSL/openssl.cnf \
      <(printf '[v3_new]\nsubjectAltName=DNS:host.docker.internal,DNS:localhost,IP:127.0.0.1\nextendedKeyUsage=serverAuth'))
  else
    openssl req \
      -nodes \
      -x509 \
      -newkey rsa:4096 \
      -keyout "$localhost_ssl_folder"/localhost.key \
      -out "$localhost_ssl_folder"/localhost.crt \
      -sha256 \
      -days 3650 \
      -subj "/C=GB/ST=A/L=B/O=C/OU=D/CN=E" \
      -addext "subjectAltName = DNS:host.docker.internal,DNS:localhost,IP:127.0.0.1" \
      -addext "extendedKeyUsage = serverAuth"
  fi
fi
