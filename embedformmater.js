const { EmbedBuilder } = require('discord.js');

/**
 * Recursively formats JSON data into an embed with selective indentation.
 * @param {Object} data - The JSON data to format.
 * @param {string} [title="Server Configuration"] - The title of the embed.
 * @returns {EmbedBuilder} - The formatted embed.
 */
function formatJSONToEmbed(data, title = "Server Configuration") {
    const embed = new EmbedBuilder()
        .setColor(0x3498db)
        .setTitle(title)
        .setTimestamp()
        .setFooter({ text: "Server Configuration", iconURL: "https://upload.wikimedia.org/wikipedia/vi/9/99/Bieu_trung_canh_ve_VN.png" });

    function formatValue(value, depth = 0) {
        const indent = depth > 0 ? "\u200B ".repeat(depth * 4) : ""; // Indent using zero-width space

        
        if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
            return value.toString();
        }

        
        if (Array.isArray(value)) {
            if (value.every(v => typeof v === "string" || typeof v === "number")) {
                
                return value.length
                    ? value.map((v, i) => `\n${indent}${i === value.length - 1 ? "└─ •" : "├─ •"} ${v}`).join("")
                    : "None";
            } else {
                
                return value.map((v, i) => `\n${indent}> ${formatValue(v, depth + 1)}`).join("");
            }
        }

        
        if (typeof value === "object" && value !== null) {
            return Object.entries(value).length
                ? Object.entries(value)
                    .map(([k, v]) => `> **${k}:** ${formatValue(v, depth + 1)}`)
                    .join("\n")
                : "None";
        }

        return "Unknown";
    }

    for (const [key, value] of Object.entries(data)) {
        embed.addFields({
            name: key,
            value: formatValue(value, 1),
            inline: false
        });
    }

    return embed;
}

module.exports = { formatJSONToEmbed };
