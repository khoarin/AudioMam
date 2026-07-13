# Back-end API image — build context is the repository root.
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY nuget.config ./
COPY src/ src/
RUN dotnet restore src/AudioMam.slnx
RUN dotnet publish src/AudioMam.Api/AudioMam.Api.csproj -c Release -o /app/publish /p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
# FFmpeg (with libmp3lame) powers the Sprint 12 download/export transcode (feature 019, research §1).
# curl is used by the compose healthcheck to probe /api/health/live.
RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg curl \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build /app/publish .
ENV ASPNETCORE_URLS=http://+:5080
EXPOSE 5080
ENTRYPOINT ["dotnet", "AudioMam.Api.dll"]
