"use client";

import { Button } from "@/components/ui/button";
import { fontVariables } from "@/lib/fonts";
import { cn } from "@/lib/utils";
import { useEffect } from "react";
import "./globals.css";

export default function GlobalError({
	error,
	reset,
}: {
	error: Error & { digest?: string };
	reset: () => void;
}) {
	useEffect(() => {
		console.error("-->", error);
	}, [error]);

	return (
		<html lang="en" suppressHydrationWarning>
			<body
				suppressHydrationWarning
				className={cn("bg-background font-sans", fontVariables)}
			>
				<div className="flex min-h-[99vh] flex-col items-start gap-4 px-2 py-8">
					<div className="space-y-2 lg:space-y-4">
						<h2 className="text-3xl font-bold lg:text-5xl">Oops!</h2>
						<p className="text-muted-foreground">Something went wrong!</p>
					</div>
					<Button onClick={() => reset()}>Try again</Button>
				</div>
			</body>
		</html>
	);
}
