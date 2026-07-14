using AudioMam.Infrastructure;

namespace AudioMam.Api.Configuration;

/// <summary>Composition for the Search context (Sprint 14, feature 022): persistence adapter + the
/// view-preference, saved-profile, and history use cases.</summary>
public static class SearchModule
{
    public static IServiceCollection AddSearchModule(this IServiceCollection services)
    {
        services.AddSearchPersistence();
        services.AddScoped<AudioMam.Application.Search.GetViewPreference.GetViewPreferenceHandler>();
        services.AddScoped<AudioMam.Application.Search.SetViewPreference.SetViewPreferenceHandler>();
        services.AddScoped<AudioMam.Application.Search.SaveProfile.SaveProfileHandler>();
        services.AddScoped<AudioMam.Application.Search.ListProfiles.ListProfilesHandler>();
        services.AddScoped<AudioMam.Application.Search.GetProfile.GetProfileHandler>();
        services.AddScoped<AudioMam.Application.Search.RenameProfile.RenameProfileHandler>();
        services.AddScoped<AudioMam.Application.Search.DeleteProfile.DeleteProfileHandler>();
        services.AddScoped<AudioMam.Application.Search.RecordSearch.RecordSearchHandler>();
        services.AddScoped<AudioMam.Application.Search.GetHistory.GetHistoryHandler>();
        services.AddScoped<AudioMam.Application.Search.ClearHistory.ClearHistoryHandler>();
        return services;
    }
}
