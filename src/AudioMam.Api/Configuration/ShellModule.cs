using AudioMam.Application.Shell.CreateWorkspace;
using AudioMam.Application.Shell.DeleteWorkspace;
using AudioMam.Application.Shell.GetActiveWorkspace;
using AudioMam.Application.Shell.GetWorkspace;
using AudioMam.Application.Shell.ListWorkspaces;
using AudioMam.Application.Shell.SetActiveWorkspace;
using AudioMam.Application.Shell.SetDefaultWorkspace;
using AudioMam.Application.Shell.UpdateWorkspace;
using AudioMam.Infrastructure;

namespace AudioMam.Api.Configuration;

/// <summary>Composition for the Shell / Workspaces context (Sprint 7): persistence adapter + use cases.</summary>
public static class ShellModule
{
    public static IServiceCollection AddShellModule(this IServiceCollection services)
    {
        services.AddShellPersistence();
        services.AddScoped<CreateWorkspaceHandler>();
        services.AddScoped<ListWorkspacesHandler>();
        services.AddScoped<GetWorkspaceHandler>();
        services.AddScoped<UpdateWorkspaceHandler>();
        services.AddScoped<GetActiveWorkspaceHandler>();
        services.AddScoped<SetActiveWorkspaceHandler>();
        services.AddScoped<DeleteWorkspaceHandler>();
        services.AddScoped<SetDefaultWorkspaceHandler>();
        return services;
    }
}
