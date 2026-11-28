# phone.tinysystems.io: the phone page and the encrypted relay between a
# Mac and its paired phones. Built from the app repo's root:
#   docker build -f relay/Dockerfile .
FROM golang:1.26 AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /relay ./relay

FROM gcr.io/distroless/static:nonroot
COPY --from=build /relay /relay
USER nonroot
EXPOSE 8080
ENTRYPOINT ["/relay"]
