FROM mcr.microsoft.com/dotnet/aspnet:11.0 AS base
# curl is only here for the health check below.
RUN apt-get update \
    && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*
USER $APP_UID
WORKDIR /app
EXPOSE 8080
EXPOSE 8081
# The API listens only after its migrations and seeding have finished, so a
# container is healthy exactly when it can take requests. Coolify waits for this
# before it stops the previous container, and Traefik routes only to healthy ones.
HEALTHCHECK --interval=5s --timeout=3s --retries=3 --start-period=120s --start-interval=2s \
    CMD curl --fail --silent --output /dev/null "http://localhost:${HTTP_PORTS:-${ASPNETCORE_HTTP_PORTS:-8080}}/healthcheck" || exit 1

FROM mcr.microsoft.com/dotnet/sdk:11.0 AS build
ARG BUILD_CONFIGURATION=Release
WORKDIR /src
COPY ["SaBai.API/SaBai.API.csproj", "SaBai.API/"]
RUN dotnet restore "SaBai.API/SaBai.API.csproj"
COPY . .
WORKDIR "/src/SaBai.API"
RUN dotnet build "./SaBai.API.csproj" -c $BUILD_CONFIGURATION -o /app/build

FROM build AS publish
ARG BUILD_CONFIGURATION=Release
RUN dotnet publish "./SaBai.API.csproj" -c $BUILD_CONFIGURATION -o /app/publish /p:UseAppHost=false

FROM base AS final
WORKDIR /app
COPY --from=publish /app/publish .
ENTRYPOINT ["dotnet", "SaBai.API.dll"]
